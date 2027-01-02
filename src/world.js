window.Sim = window.Sim || {};

Sim.CHRONICLE_CATEGORIES = ['crime', 'drama', 'life', 'season', 'build', 'blockers'];

Sim.isRoutineRotSpam = function isRoutineRotSpam(text) {
  if (!text) return false;
  return /(berries rotted inside|rotted apart|collapsed into the river|rack decay)/i.test(String(text));
};

Sim.classifyChronicleCategory = function classifyChronicleCategory(text, rawCategory = '') {
  const s = String(text || '');
  if (/^(SENTENCE CARRIED OUT|JUSTICE DROPPED)\b/i.test(s)) {
    return 'crime';
  }
  if (rawCategory === 'blockers') return 'blockers';
  if (rawCategory === 'crime' || rawCategory === 'drama' || rawCategory === 'life' ||
      rawCategory === 'season' || rawCategory === 'build') {
    return rawCategory;
  }
  if (/\b(DISGRACED|SENTENCE CARRIED OUT|JUSTICE DROPPED|WRONGFUL EXECUTION|TYRANT OVERTHROWN|REEVE'S PARDON|MAYOR'S PARDON|CORRUPT COMMUTATION|CORRUPT PARDON|CORRUPT SENTENCING|MURDER|CRIME SCENE|EYEWITNESS|TRIBUNAL|TRIAL|JUSTICE|SALEM TRAGEDY|COLD CASE|ARSON|IMPRISONED|GAOL|TOWN JAIL|JAIL|PILLORY|STOCKS|ALERT|EXILE SPOTTED|Outcast|Outlands|raided|mugged|burgling|pilfer|drive off)\b/i.test(s)) {
    return 'crime';
  }
  if (/\b(SMITTEN|TOWN DECREE|COIN SCUFFLE|TRAUMA AWAKENED|HEARTH ELECTION|BY-ELECTION|COUNCIL|HEARTH TITHE|BETRAYAL|STRAY EMBER|DROUGHT WILDFIRE|STRUCTURE FIRE|has caught fire|caught fire at|extinguished the major|beat out the major|burned out near|burned to death in the blaze|TERRITORY FEUD|confronted|skirmish|brawl|slain in combat|combat wounds|desecrated|ENGINE ERROR)\b/i.test(s)) {
    return 'drama';
  }
  if (/\b(WANDERING HOMESTEADERS|HALLOWED GROUND|Pariah Cairn|Homestead Grave|re-interred|welcomed a child|came of age|became a respected Elder|courted, bonded|adopted|Memorial Cairn|gifted food|passed away|starved to death|froze to death|completed their gaol sentence|completed their jail sentence|ENGAGED|MARRIED|reformed)\b/i.test(s)) {
    return 'life';
  }
  if (/\b(Spring thaw|Summer heat|Autumn winds|DEEP WINTER|BLIZZARD|steady rain|heavy snow|dry heatwave|skies clear|strangers awaken)\b/i.test(s)) {
    return 'season';
  }
  if (/\b(storage crate|drying rack|stone granary|wooden club|stone axe|iron axe|fishing rod|fishing pier|fish trap|cottage|stone manor|gilded manor|homestead renovated|renovated|annexed|cobble road|town hall|mead hall|town jail|boarding hall|smokehouse|storehouse|grain silo|mason's yard|works office|tally house|watchhouse|smithy|stone hearth|stone brazier|porch lantern|bridge)\b/i.test(s)) {
    return 'build';
  }
  return 'life';
};

Sim.getBuildDecayTemplate = function getBuildDecayTemplate(text, category) {
  if (category !== 'build' || !text) return '';
  const s = String(text);
  if (!/(rotted apart|collapsed into the river|burned to ash|burned down|burned and plunged|ignited!|berries rotted inside)/i.test(s)) {
    return '';
  }
  return s
    .replace(/\s+(?:at|near)\s+\(\d+\s*,\s*\d+\)/gi, '')
    .replace(/\(\d+\s*,\s*\d+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
};

Sim.World = class World {
  constructor(logCallback, opts = null) {
    this.w = Sim.CONFIG.GRID_W;
    this.h = Sim.CONFIG.GRID_H;
    this.areaScale = (this.w * this.h) / (64 * 42);
    this._externalLogCb = typeof logCallback === 'function' ? logCallback : null;
    this._chronicleListener = null;
    this.maxChronicle = 200;
    this.chronicle = [];
    this._nextChronicleId = 0;
    this._taskBlockedThrottle = Object.create(null);
    this._taskBlockedThrottleCount = 0;
    this._lastPathFail = {
      tick: -1, npcId: 0, fromX: -1, fromY: -1, toX: -1, toY: -1,
      adjacent: false, failReason: '', nodesExpanded: 0, nodeCap: 0, goalTile: ''
    };
    this.log = (text, category = '', meta = null) => this.addLog(text, category, meta);

    this.tickCount = 0;
    this.selectedNpcId = 0;
    this._intentTraceNpcId = 0;
    this._intentTraceTick = -1;
    this._intentTraceCount = 0;
    this._intentTrace = [
      { label: '', score: 0, status: '', reason: '' },
      { label: '', score: 0, status: '', reason: '' },
      { label: '', score: 0, status: '', reason: '' },
      { label: '', score: 0, status: '', reason: '' }
    ];
    this.day = 1;
    this.year = 1;
    this.season = 'Spring';
    this.seasonProgress = (8 / 24) / (Sim.CONFIG.DAYS_PER_SEASON || 7);
    this.snowCover = 0;
    this.hour = 8;
    this.ambientTemp = 11;

    this.weather = 'Clear';
    this.weatherTimer = 250;
    this.windAngle = Math.random() * Math.PI * 2;
    this.windSpeed = 0.4;

    this.recentEvents = [];
    this.crimeScenes = [];
    this.activeCases = [];
    this.recentClosedCases = [];
    this.recentAutopsies = [];
    this.nextCaseId = 0;
    this.activeBlazes = [];
    this.nextBlazeId = 0;
    this._droughtFireCooldown = 160;
    this._estateFireAlertTick = Object.create(null);
    this._lastTribunalTick = -1;
    this.hasPendingThiefTribunal = false;
    this.heatDelta = new Float32Array(this.w * this.h);
    this.snowGrid = new Float32Array(this.w * this.h);
    this.riverY = new Int16Array(this.w);
    this.riverY.fill(-1);
    this.mapArchetype = 'classic_valley';
    this.worldSeed = (opts && opts.seed != null) ? String(opts.seed).trim() : '';
    this.isCustomSeed = Boolean(
      opts && (opts.isCustomSeed !== undefined ? opts.isCustomSeed : (typeof opts.seed === 'string' && opts.seed.trim().length > 0))
    );
    this.suppressEarlyGuestRoll = Boolean(opts && opts.suppressEarlyGuestRoll);
    this.crossroadsWavesWithoutGuest = 0;
    this.startingVibe = (opts && opts.vibe === 'high_drama') ? 'high_drama' : 'standard';
    this.spawnAnchorX = this.w >> 1;
    this.spawnAnchorY = this.h >> 1;
    this.landCompGrid = new Uint8Array(this.w * this.h);
    this._primaryLandComp = 1;
    this._landCompDirty = true;
    this._hasBridgeCached = false;

    // Pre-allocated zero-GC room flood-fill, estate union, & 2-tile homestead lot buffers
    const maxCells = this.w * this.h;
    this._roomVis = new Uint8Array(maxCells);
    this._roomQx = new Int16Array(maxCells);
    this._roomQy = new Int16Array(maxCells);
    this._compIdx = new Int16Array(maxCells);
    this.roomGrid = new Int16Array(maxCells);
    this.structureEstateGrid = new Int16Array(maxCells);
    this.ruinEstateGrid = new Int16Array(maxCells);
    this._prevStructEstateGrid = new Int16Array(maxCells);
    this.lotEstateGrid = new Int16Array(maxCells);
    this.estateGrid = this.lotEstateGrid;
    this.lotContestedGrid = new Uint8Array(maxCells);
    this._commonfolkPrivateGrid = new Uint8Array(maxCells);
    this._adjWallCountGrid = new Uint8Array(maxCells);
    this._bhSiteScanFailUntil = 0;
    this.lightGrid = new Uint8Array(maxCells);
    this.porchLanternGrid = new Uint8Array(maxCells);
    this.trafficGrid = new Uint16Array(maxCells);
    this.roadGrid = new Uint8Array(maxCells);
    this.roadBuiltDayGrid = new Uint16Array(maxCells);
    // v2.8.1: Pre-allocated zero-GC buffers for Mason orthogonal hub-and-spoke road planner
    const maxRoadStates = maxCells * 4;
    this._roadDist = new Int32Array(maxRoadStates);
    this._roadStamp = new Int32Array(maxRoadStates);
    this._roadPrev = new Int32Array(maxRoadStates);
    this._roadHeapState = new Int32Array(maxRoadStates);
    this._roadHeapCost = new Int32Array(maxRoadStates);
    this._roadStampVal = 0;
    this._roadOutX = new Int16Array(512);
    this._roadOutY = new Int16Array(512);
    this._roadOutLen = 0;
    this._roadSkipUntil = Object.create(null);
    // v2.8.2: Flat fire smolder grace & damp/fireproof cooldown arrays + Moot Hall Quench Flask reserve
    this.fireSmolderGrid = new Uint16Array(maxCells);
    this.fireDampGrid = new Uint16Array(maxCells);
    this.mootQuenchFlasks = 0;
    this.cemeteryGrid = new Uint8Array(maxCells);
    // v2.8.0: District Zoning ("Town-Planning Brush") flat layers + counters (zero per-tick allocations!)
    this.zoneGrid = new Uint8Array(maxCells);
    this.clearGrid = new Uint8Array(maxCells);
    // v2.8.12: Living Town Maturity — walkable cosmetic ambient prop layer (0 = empty, 1..20 = prop ID)
    this.ambientClutterGrid = new Uint8Array(maxCells);
    this.laundryLines = [];
    this._nextLaundryLineId = 1;
    this.intersectionAnchors = [];
    this._nextIntersectionAnchorId = 1;
    this._zonedTileCount = 0;
    this._clearTileCount = 0;
    this._zoneCounts = { plaza: 0, estates: 0, craft: 0, commons: 0, clear: 0 };
    this._zoneOverlayDirty = true;
    this._activeBurningCount = 0;
    this.zoningOrdinanceActive = false;
    this.zoningOrdinanceCooldownUntilDay = 0;
    this.lastZoningVote = null;
    this.surveyMode = false;
    this._zoneScoreBuf = {
      plaza: 0, estates: 0, craft: 0, commons: 0, unzoned: 0,
      total: 0, dominantZone: 0, bonus: 0, restricted: false, encroachedZone: 0
    };
    // v1.2.2: Decaying crime-heat tint + fixed 96-slot story marker ring buffer for the Crime story view (zero per-frame allocation!)
    this.crimeHeatGrid = new Float32Array(maxCells);
    this.MAX_STORY_MARKERS = 96;
    this.storyMarkers = new Array(this.MAX_STORY_MARKERS);
    for (let i = 0; i < this.MAX_STORY_MARKERS; i++) {
      this.storyMarkers[i] = { active: false, kind: 0, x: 0, y: 0, tick: 0, day: 0, npcId: 0 };
    }
    this._storyMarkerHead = 0;
    this._lastMigrationDay = -99;
    this._lastCommonerMigrationDay = 0;
    this.lightDirty = true;
    this._lastLightEvalTick = -999;
    this._lastLightDuskMask = -1;
    this._roomEstateId = new Int16Array(512);
    this._estateParent = new Int16Array(512);
    this._rootPreferredEstId = new Int16Array(512);
    this._usedEstateIds = new Uint8Array(512);
    this._healDoorX = new Int16Array(16);
    this._healDoorY = new Int16Array(16);
    this._inZeroDoorHealPass = false;
    this._pruningOrphans = false;
    this._estateById = new Array(512);
    this._nextEstateId = 0;
    this.estateHistory = Object.create(null);
    this._derelictEstateCount = 0;
    this.abandonedSites = [];
    this._nextAbandonedSiteId = 1;
    this.civicSiteCooldowns = [];
    this._inConnectivityPass = false;
    this._estateResCache = Object.create(null);
    this._estateResCacheTick = -999;
    this._litRoomHearth = new Uint8Array(512);
    this._litEstateHearth = new Uint8Array(512);
    this._clanCenterX = new Int16Array(128);
    this._clanCenterY = new Int16Array(128);
    this._clanCenterCount = 0;
    this._lastClanCenterTick = -99;
    this._npcsRef = null;
    this.rooms = [];
    this._roomsRevision = 0;
    this._pathRev = 0;
    this._roadRev = 0;
    this.estates = [];
    this.gaolEstateId = 0;
    this.gaol = null;
    this.gaolProject = null;
    this.tavernEstateId = 0;
    this.tavern = null;
    this._roomsRevision = 0;
    this.tavernProject = null;
    this.tavernCharterPassed = false;
    this.tavernCharterCooldownUntilDay = 0;
    this.lastTavernVote = null;
    this.tavernAle = 0;
    this.tavernAleCap = 60;
    this.mootEstateId = 0;
    this.mootHall = null;
    this.mootHallProject = null;
    this.guildhallEstateId = 0;
    this.guildhall = null;
    this.guildhallProject = null;
    this.townMootPoint = null;
    this.activeVoteSession = null;
    this._nextVoteSessionId = 1;
    this.lastMootSummary = null;
    this.activeTribunalHearing = null;
    this.boardingHalls = [];
    this.boardingHallProject = null;
    this.cemetery = null;
    this.cairnBlockedAnnexCount = 0;
    this.lastCemeteryVote = null;
    this._activeCairns = [];
    this._regSlotGrid = new Int16Array(maxCells);
    this._tileRegistryById = new Array(128);
    this.initTileRegistries();
    this.funAuraGrid = new Uint8Array(maxCells);
    this.funAuraDirty = true;
    this.civicMarks = 45;
    this.civicMarksBreakdown = { prosperity: 0, petitions: 0, milestones: 0 };
    this.MAX_MARKS_POPUPS = 8;
    this.marksPopups = new Array(this.MAX_MARKS_POPUPS);
    for (let mi = 0; mi < this.MAX_MARKS_POPUPS; mi++) {
      this.marksPopups[mi] = { active: false, x: 0, y: 0, amount: 0, label: '', tick: -1 };
    }
    this._marksPopupHead = 0;
    this.frontierChunks = { center: true, north: false, south: false, west: false, east: false, nw: false, ne: false, sw: false, se: false };
    this.frontierPurchasedCount = 0;
    this.unlockedTileGrid = new Uint8Array(maxCells);
    const fCfg = (Sim.CONFIG && Sim.CONFIG.FRONTIER) || { PAD_X: 32, PAD_Y: 24, STARTER_W: 112, STARTER_H: 68 };
    this.unlockedBounds = { minX: fCfg.PAD_X, minY: fCfg.PAD_Y, maxX: fCfg.PAD_X + fCfg.STARTER_W, maxY: fCfg.PAD_Y + fCfg.STARTER_H };
    this.civicPetition = {
      active: false, id: '', title: '', desc: '', reward: 0, category: '',
      startedDay: 0, startMetric: 0, progress: 0, target: 1, nextOfferDay: 2,
      completedIds: [], dismissedCount: 0, expiredCount: 0
    };
    this.completedMilestones = Object.create(null);
    this.establishedInstitutions = {
      blacksmith: false, blacksmithEstablishedDay: 0, blacksmithVacantSinceDay: 0, blacksmithStationX: -1, blacksmithStationY: -1,
      alchemist: false, alchemistEstablishedDay: 0, alchemistVacantSinceDay: 0, alchemistStationX: -1, alchemistStationY: -1
    };
    this.frontierGroundsVoucher = 0;
    this._dailyCraftMarks = 0;
    this._dailyCraftMarksDay = 1;
    this.playerProps = [];
    this._nextPlayerPropId = 1;
    this.constructionJobs = [];
    this._nextConstructionJobId = 1;
    this._matNeedScratch = { wood: 0, stone: 0 };
    this._mutatingPlayerProp = false;
    this.arenas = [];
    this.activeArenaBout = null;
    this._nextArenaBoutId = 1;
    this._nextArenaBoutTick = 0;
    this.MAX_TOMATO_THROWS = 12;
    this.tomatoThrows = new Array(this.MAX_TOMATO_THROWS);
    for (let ti = 0; ti < this.MAX_TOMATO_THROWS; ti++) {
      this.tomatoThrows[ti] = { active: false, fromX: 0, fromY: 0, toX: 0, toY: 0, startTick: 0, durationTicks: 14, throwerId: 0, targetId: 0 };
    }
    this._tomatoThrowHead = 0;
    this.MAX_ANVIL_DROPS = 4;
    this.anvilDrops = new Array(this.MAX_ANVIL_DROPS);
    for (let ai = 0; ai < this.MAX_ANVIL_DROPS; ai++) {
      this.anvilDrops[ai] = { active: false, x: 0, y: 0, startTick: 0, victimId: 0 };
    }
    this._anvilDropHead = 0;
    // v2.8.18: Player-triggered Divine Smite, tactile map interactions & Town Decrees (zero unprompted step() cost)
    this.smiteCooldownUntil = 0;
    this.MAX_SMITE_FX = 4;
    this.smiteStrikes = new Array(this.MAX_SMITE_FX);
    for (let si = 0; si < this.MAX_SMITE_FX; si++) {
      this.smiteStrikes[si] = { active: false, x: 0, y: 0, startTick: 0, victimId: 0, isDarkSmite: false };
    }
    this._smiteStrikeHead = 0;
    this.MAX_SCORCH_MARKS = 8;
    this.scorchMarks = new Array(this.MAX_SCORCH_MARKS);
    for (let mi = 0; mi < this.MAX_SCORCH_MARKS; mi++) {
      this.scorchMarks[mi] = { active: false, x: 0, y: 0, startTick: 0, endTick: 0 };
    }
    this._scorchMarkHead = 0;
    this.coinTossCooldownUntil = 0;
    this.MAX_DROPPED_COINS = 6;
    this.droppedCoins = new Array(this.MAX_DROPPED_COINS);
    for (let ci = 0; ci < this.MAX_DROPPED_COINS; ci++) {
      this.droppedCoins[ci] = { active: false, id: 0, x: 0, y: 0, startTick: 0, expireTick: 0, claimedById: 0 };
    }
    this._nextDroppedCoinId = 1;
    this._activeDroppedCoinCount = 0;
    this.bushShakeCooldowns = Object.create(null);
    this.playerDecrees = {
      tavernRoundCooldownUntil: 0,
      tavernRoundUntil: 0,
      plazaBellCooldownUntil: 0,
      plazaBellUntil: 0,
      plazaBellX: -1,
      plazaBellY: -1,
      patrolSurgeCooldownUntil: 0,
      patrolSurgeUntil: 0,
      patrolSurgeX: -1,
      patrolSurgeY: -1,
      patrolSurgeRadius: 10
    };
    // v2.9.0: Tier 2 Industrial Quarter multi-tile workshops
    this.industrialWorkshops = [];
    this._nextIndustrialWorkshopId = 1;
    // v3.4.0 / v3.5.1: Milestone-gated Sector Managers, Directives, Office Caucuses & Low-Pop Caravan
    this.sectorManagers = { industry: 0, food: 0, security: 0, culture: 0 };
    this.sectorUnlocked = { industry: false, food: false, security: false, culture: false };
    this.directives = {
      industry: { task: '', expiresAt: 0, issuedBy: 0 },
      food: { task: '', expiresAt: 0, issuedBy: 0 },
      security: { task: '', expiresAt: 0, issuedBy: 0 },
      culture: { task: '', expiresAt: 0, issuedBy: 0 }
    };
    this.sectorCaucuses = { industry: null, food: null, security: null, culture: null };
    this.lowPopCaravanNextDay = 0;
    this.seasonalDecor = [];
    this._nextSeasonalDecorId = 1;
    this.seasonalDecorGrid = new Int16Array(maxCells);
    this.yearFestivalMask = 0;
    this.festivalMaskYear = 0;
    this.marketDay = this.createDefaultMarketDay
      ? this.createDefaultMarketDay()
      : {
          active: false, phase: 'idle', visitCount: 0, peddlerName: '', peddlerSeed: 0,
          x: -1, y: -1, rx: -1, ry: -1, entryX: -1, entryY: -1, stallX: -1, stallY: -1,
          facing: 1, moveCd: 0, stallOpenTick: 0, stallCloseTick: 0, nextMarketDay: 12,
          lastMarketSeason: '', lastMarketYear: 0, tradesCount: 0, exportsSold: 0,
          fencedCount: 0, theftsCaught: 0, fledReason: '',
          stockDecor: 0, stockWhetstone: 0, stockSweetmeats: 0, stockTomes: 0,
          initialWares: 0, _stuckSteps: 0
        };
    this.crossroads = this.createDefaultCrossroads();
    this.crossroadsUiAttached = false;
    this._vipIds = new Int16Array(8);
    this._vipThreatLevel = new Uint8Array(8);
    this._vipCount = 0;
    this._vipCacheTick = -1;
    this._lastBlacksmithEurekaDay = -99;
    this._lastAlchemistEurekaDay = -99;
    // v3.5.0 / v3.5.1: Special Guests, Pet Companions, Cult Dark Smite & Secret Codex tracking
    this.seenSpecialGuests = Object.create(null);
    this.crossroadsWavesWithoutGuest = 0;
    this.unlockedBowlingProp = false;
    this.darkSmiteCooldownUntil = 0;
    this.pets = [];
    this._nextPetId = 1;
    this.webTraps = [];
    this.relicHoles = [];
    this.lightningProsthetics = 0;
    this._awakenedDisciplines = Object.create(null);
    this._activeGuests = [];
    this._activeGuestById = Object.create(null);
    this._activeGuestCount = 0;
    this._activeGuestTick = -1;
    this.alchemyFormulas = { poultice: false, frostTonic: false, calmingDraught: false, quenchFlask: false };
    this.societies = [];
    this.nextSocietyId = 1;
    this._syndicateExileTruceUntil = 0;
    this._syndicateReformCdUntilDay = 0;
    this._cultReformCdUntilDay = 0;
    this.activeFuneral = null;
    this._reinterringCairn = false;
    this.pendingPariahBurials = [];
    this.council = this.createCouncilState();
    this.outlands = [];
    this.exileAlertTimer = 0;
    this.exileAlertTargetId = 0;
    this.exileAlertX = -1;
    this.exileAlertY = -1;
    this.watchDispatchKind = '';
    this.watchDispatchTargetId = 0;
    this.watchDispatchCaseId = 0;
    this.watchDispatchX = -1;
    this.watchDispatchY = -1;
    this.watchDispatchUntil = 0;
    this.watchDispatchReporterId = 0;
    this.hunterComplaints = [];
    this._nextHunterComplaintId = 1;
    this._wildStepOut = { x: 0, y: 0 };
    this._specCovTick = -1;
    this._specCov = {
      freeProvisioners: 0,
      freeNonMonopolyCultivators: 0,
      freeGroveTenders: 0,
      freeMasons: 0,
      freeVillagers: 0,
      freeNonSleuthWatchmen: 0,
      freeGravetenders: 0,
      freeSleuths: 0,
      livingNonExiled: 0
    };
    this._lastAlertedExileTick = Object.create(null);
    this.feudPairs = Object.create(null);
    this.brawlTruceUntil = Object.create(null);
    this._dangerForecastTick = -999;
    this._dangerForecastCache = null;
    this._announcedManors = Object.create(null);
    this.paddocks = [];
    this._nextPaddockId = 0;
    this.MAX_WILDLIFE = Sim.CONFIG.MAX_WILDLIFE || 14;
    this.wildlife = new Array(this.MAX_WILDLIFE);
    for (let wi = 0; wi < this.MAX_WILDLIFE; wi++) {
      this.wildlife[wi] = {
        slot: wi,
        id: 0,
        active: false,
        kind: 'deer',
        x: 0,
        y: 0,
        rx: 0,
        ry: 0,
        tx: 0,
        ty: 0,
        hp: 20,
        maxHp: 20,
        state: 'grazing',
        moveCd: 0,
        fleeTicks: 0,
        facing: 1,
        targetedById: 0,
        spawnDay: 1,
        grazeCd: 0,
        raidTargetX: -1,
        raidTargetY: -1,
        raidTargetKind: '',
        lastRaidedTick: -9999,
        lastRaidedX: -1,
        lastRaidedY: -1,
        bountyUntil: 0,
        bountyById: 0
      };
    }
    this._nextWildlifeId = 0;
    this._wildlifeRespawnCd = 90;
    this._waterTileCount = 0;
    this.MAX_FISH_SHOALS = Sim.CONFIG.MAX_FISH_SHOALS || 18;
    this.fishShoals = new Array(this.MAX_FISH_SHOALS);
    for (let fi = 0; fi < this.MAX_FISH_SHOALS; fi++) {
      this.fishShoals[fi] = {
        slot: fi,
        id: 0,
        active: false,
        x: 0,
        y: 0,
        stock: 0,
        maxStock: 5,
        driftCd: 0
      };
    }
    this._nextShoalId = 0;
    this.clans = [];
    this.nextClanId = 1;
    this._clanFoundCooldownUntilDay = 0;
    this._nextMarriageTick = 0;
    this._nextBetrothalTick = 0;
    this._clanById = Object.create(null);
    this._survivedWinterCount = 0;
    this._knowledgeLostEstates = Object.create(null);
    this._lastWildEurekaDay = -99;
    this.onEurekaEvent = null;
    this._generatingMap = false;
    this.terrainDirty = true;
    this.terrainDirtySoft = false;
    this._terrainDirtyFull = true;
    this._terrainDirtyMinX = 0;
    this._terrainDirtyMinY = 0;
    this._terrainDirtyMaxX = this.w - 1;
    this._terrainDirtyMaxY = this.h - 1;
    this._dirtyRectX0 = new Int16Array(64);
    this._dirtyRectY0 = new Int16Array(64);
    this._dirtyRectX1 = new Int16Array(64);
    this._dirtyRectY1 = new Int16Array(64);
    this._dirtyRectCount = 0;
    this._activeBurningCount = 0;
    this.recentDeathsByName = Object.create(null);
    this.maxPinned = 5;
    this.pinnedIds = [];
    this._pinColorSlot = Object.create(null);

    this.stats = {
      deaths: { starvation: 0, cold: 0, fire: 0, combat: 0, execution: 0, oldAge: 0 },
      totalDeaths: 0,
      sumDeathAge: 0,
      bubbleCounts: Object.create(null),
      lifetimeCured: 0,
      lifetimeRotted: 0,
      thefts: 0,
      skirmishes: 0,
      giftsShared: 0,
      bushCount: 0,
      treeCount: 0,
      ripeBerries: 0,
      storedBerries: 0,
      storedRations: 0,
      enclosedHomes: 0,
      totalRooms: 0,
      multiRoomEstates: 0,
      stoneManors: 0,
      turfFeuds: 0,
      bedsBuilt: 0,
      indoorTiles: 0,
      memorials: 0,
      murders: 0,
      tribunals: 0,
      tribunalGuilty: 0,
      tribunalInnocent: 0,
      theftTribunals: 0,
      exiles: 0,
      tribunalExiles: 0,
      porchLanterns: 0,
      streetLamps: 0,
      litLamps: 0,
      snuffedLamps: 0,
      dirtPaths: 0,
      cobbleRoads: 0,
      saplingsPlanted: 0,
      imprisonments: 0,
      rehabilitated: 0,
      outlandsExiles: 0,
      exileIncursions: 0,
      exileAlerts: 0,
      consecratedCairns: 0,
      homesteadCairns: 0,
      pariahCairns: 0,
      reinterredCairns: 0,
      cemeteryConsecrated: 0,
      clansFounded: 0,
      cairnDesecrations: 0,
      councilElections: 0,
      councilLobbyActs: 0,
      councilBribes: 0,
      councilPardons: 0,
      councilTithes: 0,
      tyrantOverthrows: 0,
      corruptRulings: 0,
      migrants: 0,
      migrationWaves: 0,
      crossroadsEvents: 0,
      crossroadsAdmitted: 0,
      crossroadsBarred: 0,
      eurekaAwakenings: 0,
      knowledgeLost: 0,
      storedGrain: 0,
      storedSmokedMeat: 0,
      storedLeather: 0,
      storedRawMeat: 0,
      storedRawHide: 0,
      fishShoals: 0,
      fishCatches: 0,
      storedRawFish: 0,
      storedSmokedFish: 0,
      fishingDocks: 0,
      fishTraps: 0,
      fishTrapRaids: 0,
      wildGame: 0,
      hunts: 0,
      poachings: 0,
      cropRaids: 0,
      avgFun: 65,
      civicMarksEarned: 0,
      treesCleared: 0,
      tavernRoundsBought: 0,
      plazaBellsRung: 0,
      tribunalsCompleted: 0,
      syndicatesDismantled: 0,
      pillorySentences: 0,
      zoningViolations: 0,
      clearTilesReclaimed: 0,
      tomatoThrows: 0,
      arenaBouts: 0,
      seasonalDecorCount: 0,
      seasonalDecorPlaced: 0,
      marketVisits: 0,
      marketTrades: 0,
      marketExports: 0,
      storedWood: 0,
      storedStone: 0,
      herbPatches: 0,
      storedHerbs: 0,
      storedPoultices: 0,
      storedFrostTonics: 0,
      storedCalmingDraughts: 0,
      storedQuenchFlasks: 0,
      firesQuenched: 0,
      bucketDouses: 0,
      remediesDistilled: 0,
      remediesUsed: 0,
      storedNightshade: 0,
      storedPoisonVials: 0,
      toxinsBrewed: 0,
      poisonsSold: 0,
      poisonMurders: 0,
      cropPlots: 0,
      paddocks: 0,
      seedLedgers: 0,
      psycheSnaps: 0,
      tavernBuilt: 0,
      societiesFounded: 0,
      societyExtortions: 0,
      societyRituals: 0,
      societyExposures: 0,
      societiesDismantled: 0,
      ringleadersUnmasked: 0,
      tavernAle: 0,
      tavernBrawls: 0,
      tavernVotesPassed: 0,
      tavernVotesRejected: 0,
      tavernMugsServed: 0
    };
    this.honoredNames = Object.create(null);

    this.grid = [];
    if (opts && opts.skipGenerate) {
      this._generatingMap = true;
      this._isDvrProxy = true;
      const T = Sim.CONFIG.TILES;
      for (let y = 0; y < this.h; y++) {
        const row = [];
        for (let x = 0; x < this.w; x++) {
          row.push(this.createTile(T.GRASS));
        }
        this.grid.push(row);
      }
      this.terrainDirty = true;
    } else {
      this.generateMap((opts && opts.mapArchetype) || 'random');
      this.recalculateRooms();
      this.recalculateLightGrid();
      this.refreshEcoCounts();
      this.ambientTemp = this.computeTargetAmbientTemp();
      if (this.rollYearFestivalMask) this.rollYearFestivalMask(false);
    }
  }

  setChronicleListener(fn) {
    this._chronicleListener = typeof fn === 'function' ? fn : null;
  }

  // kind: 1 = Murder, 2 = Arson, 3 = Theft, 4 = Exile Incursion Sighting
  stampCrimeHeat(x, y, severity = 'low') {
    if (!this.inBounds(x, y) || !this.crimeHeatGrid) return;
    const sev = severity || 'low';
    const heat = sev === 'high' ? 1.45 : (sev === 'medium' ? 0.85 : 0.38);
    const radius = sev === 'high' ? 5 : (sev === 'medium' ? 4 : 3);
    const hg = this.crimeHeatGrid;
    const denom = radius + 1;
    for (let dy = -radius; dy <= radius; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= this.h) continue;
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= this.w) continue;
        const d = Math.hypot(dx, dy);
        if (d > radius + 0.01) continue;
        const idx = ny * this.w + nx;
        const falloff = 1 - (d / denom);
        hg[idx] = Math.min(2.0, hg[idx] + heat * falloff);
      }
    }
  }

  recordStoryEvent(kind, x, y, npcId = 0) {
    if (!this.inBounds(x, y) || !this.storyMarkers) return;
    const m = this.storyMarkers[this._storyMarkerHead];
    this._storyMarkerHead = (this._storyMarkerHead + 1) % this.MAX_STORY_MARKERS;
    m.active = true;
    m.kind = kind;
    m.x = x;
    m.y = y;
    m.tick = this.tickCount;
    m.day = this.day;
    m.npcId = npcId || 0;

    const sev = (kind === 1 || kind === 2) ? 'high' : (kind === 4 ? 'medium' : 'low');
    this.stampCrimeHeat(x, y, sev);
  }

  decayCrimeHeat() {
    const hg = this.crimeHeatGrid;
    if (!hg) return;
    for (let i = 0; i < hg.length; i++) {
      const v = hg[i];
      if (v > 0) hg[i] = v < 0.015 ? 0 : v * 0.992;
    }
    // Story markers expire after 4 in-game days
    const maxAge = 4 * 24 * Sim.CONFIG.TICKS_PER_HOUR;
    for (let i = 0; i < this.storyMarkers.length; i++) {
      const m = this.storyMarkers[i];
      if (m.active && (this.tickCount - m.tick) > maxAge) m.active = false;
    }
  }

  getStoryEventsAt(x, y) {
    const out = [];
    if (!this.storyMarkers) return out;
    for (let i = 0; i < this.storyMarkers.length; i++) {
      const m = this.storyMarkers[i];
      if (m.active && Math.abs(m.x - x) <= 1 && Math.abs(m.y - y) <= 1) out.push(m);
    }
    out.sort((a, b) => b.tick - a.tick);
    return out;
  }

  isPinned(npcId) {
    return Boolean(npcId && this.pinnedIds.indexOf(npcId) !== -1);
  }

  getPinColorSlot(npcId) {
    return (npcId && this._pinColorSlot[npcId] !== undefined) ? this._pinColorSlot[npcId] : 0;
  }

  togglePin(npcId) {
    if (!npcId) return false;
    const idx = this.pinnedIds.indexOf(npcId);
    if (idx !== -1) {
      this.pinnedIds.splice(idx, 1);
      delete this._pinColorSlot[npcId];
      return false;
    }
    if (this.pinnedIds.length >= this.maxPinned) {
      const evictedId = this.pinnedIds.shift();
      delete this._pinColorSlot[evictedId];
    }
    // Pick first unused color slot 0..4 so existing pinned rings never shift colors!
    let chosenSlot = 0;
    for (let s = 0; s < this.maxPinned; s++) {
      let used = false;
      for (let i = 0; i < this.pinnedIds.length; i++) {
        if (this._pinColorSlot[this.pinnedIds[i]] === s) {
          used = true;
          break;
        }
      }
      if (!used) {
        chosenSlot = s;
        break;
      }
    }
    this.pinnedIds.push(npcId);
    this._pinColorSlot[npcId] = chosenSlot;
    return true;
  }

  removePin(npcId) {
    const idx = this.pinnedIds.indexOf(npcId);
    if (idx === -1) return false;
    this.pinnedIds.splice(idx, 1);
    delete this._pinColorSlot[npcId];
    return true;
  }

  clearPins() {
    this.pinnedIds.length = 0;
    this._pinColorSlot = Object.create(null);
  }

  describeBlockingTile(x, y) {
    if (!this.inBounds(x, y)) return 'out of bounds';
    const tile = this.grid[y] && this.grid[y][x];
    if (!tile) return 'blocked tile';
    if (tile.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(x, y))) return 'locked frontier';
    if (tile.onFire) return 'fire';
    if (this.isPlayerPlacedPropTile && this.isPlayerPlacedPropTile(tile)) return 'player prop';
    const T = Sim.CONFIG && Sim.CONFIG.TILES;
    const tp = tile.type;
    if (!tp) return 'blocked tile';
    if (T && tp === T.BERRY_BUSH) return 'berry bush';
    if (T && tp === T.STONE_NODE) return 'stone outcrop';
    if (T && tp === T.WATER) return 'water';
    if (T && tp === T.CLIFF) return 'cliff';
    return tp.name ? tp.name.toLowerCase() : 'blocked tile';
  }

  describePathGoalTile(tx, ty, npc = null) {
    if (!this.inBounds(tx, ty)) return 'out_of_bounds';
    const tile = this.grid[ty] && this.grid[ty][tx];
    if (!tile) return 'unknown';
    const base = (tile.type && tile.type.id !== undefined && tile.type.name)
      ? tile.type.name.toLowerCase().replace(/\s+/g, '_')
      : 'unknown';
    const tags = [];
    const idx = ty * this.w + tx;
    if (tile.frontierLocked || (this.isTileUnlocked && !this.isTileUnlocked(tx, ty))) tags.push('frontier_locked');
    if (tile.onFire) tags.push('on_fire');
    if (this.isPlayerPlacedPropTile && this.isPlayerPlacedPropTile(tile)) tags.push('player_prop');
    if (tile.isIndoors) tags.push(`indoors:rm${tile.roomId || 0}`);
    if (npc && npc.isRivalTurfYardTile && npc.isRivalTurfYardTile(this, tx, ty)) tags.push('rival_yard');
    if (npc && npc.isCommonfolk && this._commonfolkPrivateGrid && this._commonfolkPrivateGrid[idx]) tags.push('private_yard');
    if (this.lotEstateGrid && this.lotEstateGrid[idx] > 0) tags.push(`yard:est${this.lotEstateGrid[idx]}`);
    return tags.length > 0 ? `${base} (${tags.join(',')})` : base;
  }

  setLastPathFail(npc, tx, ty, adjacent, failReason, nodesExpanded, nodeCap, goalTile = '') {
    let pf = this._lastPathFail;
    if (!pf) {
      pf = {
        tick: -1, npcId: 0, fromX: -1, fromY: -1, toX: -1, toY: -1,
        adjacent: false, failReason: '', nodesExpanded: 0, nodeCap: 0, goalTile: ''
      };
      this._lastPathFail = pf;
    }
    pf.tick = this.tickCount | 0;
    pf.npcId = (npc && npc.id) ? (npc.id | 0) : 0;
    pf.fromX = (npc && typeof npc.x === 'number') ? (npc.x | 0) : -1;
    pf.fromY = (npc && typeof npc.y === 'number') ? (npc.y | 0) : -1;
    pf.toX = tx | 0;
    pf.toY = ty | 0;
    pf.adjacent = Boolean(adjacent);
    pf.failReason = failReason || 'exhausted';
    pf.nodesExpanded = nodesExpanded | 0;
    pf.nodeCap = nodeCap | 0;
    pf.goalTile = goalTile || this.describePathGoalTile(tx, ty, npc);
    return pf;
  }

  logTaskBlocked(npc, taskLabel, reasonKey, detail = '', pos = null, extraMeta = null) {
    const task = String(taskLabel || 'complete task').trim();
    const ALLOWED = {
      blocked_tile: 1,
      no_materials: 1,
      no_site: 1,
      unreachable: 1,
      zone_mismatch: 1,
      frontier_locked: 1
    };
    const rKey = ALLOWED[reasonKey] ? reasonKey : 'no_site';
    const npcId = (npc && npc.id) ? (npc.id | 0) : 0;
    const who = (npc && npc.name) ? npc.name : 'Villager';
    const now = this.tickCount | 0;
    const map = this._taskBlockedThrottle || (this._taskBlockedThrottle = Object.create(null));
    const throttleKey = `${npcId}|${task}|${rKey}`;
    const until = map[throttleKey];
    if (until !== undefined && now < until) return false;
    if (this._taskBlockedThrottleCount > 512) {
      let kept = 0;
      for (const k in map) {
        if (map[k] <= now) delete map[k];
        else kept++;
      }
      this._taskBlockedThrottleCount = kept;
    }
    if (until === undefined) this._taskBlockedThrottleCount++;
    map[throttleKey] = now + 420;

    let normPos = null;
    if (Array.isArray(pos) && pos.length >= 2) {
      normPos = [pos[0] | 0, pos[1] | 0];
    } else if (npc && typeof npc.x === 'number' && typeof npc.y === 'number') {
      normPos = [npc.x | 0, npc.y | 0];
    }

    let pf = extraMeta || null;
    if (!pf && (rKey === 'unreachable' || rKey === 'frontier_locked') && normPos) {
      const lpf = this._lastPathFail;
      if (lpf && lpf.tick === now && lpf.npcId === npcId && lpf.toX === normPos[0] && lpf.toY === normPos[1]) {
        pf = lpf;
      } else if (npc && npc._lastFailToX === normPos[0] && npc._lastFailToY === normPos[1] && npc._lastFailReason) {
        pf = {
          fromX: (npc && typeof npc.x === 'number') ? (npc.x | 0) : -1,
          fromY: (npc && typeof npc.y === 'number') ? (npc.y | 0) : -1,
          failReason: npc._lastFailReason,
          nodesExpanded: npc._lastFailNodes | 0,
          nodeCap: npc._lastFailCap | 0,
          goalTile: npc._lastFailGoal || ''
        };
      }
    }

    const hasDiag = Boolean(pf || rKey === 'frontier_locked' || rKey === 'unreachable');
    const failReason = pf ? (pf.failReason || '') : (rKey === 'frontier_locked' ? 'frontier_locked' : '');
    const nodesExpanded = pf ? (pf.nodesExpanded | 0) : 0;
    const nodeCap = pf ? (pf.nodeCap | 0) : 0;
    const goalTile = (pf && pf.goalTile) ? pf.goalTile : (hasDiag && normPos ? this.describePathGoalTile(normPos[0], normPos[1], npc) : '');
    const fromPos = (pf && pf.fromX >= 0 && pf.fromY >= 0)
      ? [pf.fromX | 0, pf.fromY | 0]
      : ((npc && typeof npc.x === 'number' && typeof npc.y === 'number') ? [npc.x | 0, npc.y | 0] : null);
    const toPos = normPos;

    let reasonText = detail ? String(detail) : rKey.replace(/_/g, ' ');
    if (failReason && reasonText.indexOf(`[${failReason}]`) === -1) {
      reasonText = `${reasonText} [${failReason}]`;
    }
    const coordStr = normPos ? ` at (${normPos[0]},${normPos[1]})` : '';
    const msg = `${who} couldn't ${task}${coordStr} \u2014 ${reasonText}`;
    this.addLog(msg, 'blockers', { pos: normPos, npcId, reasonKey: rKey, task, failReason });
    if (Sim.Logger && Sim.Logger.record) {
      const payload = {
        npc: who,
        npcId,
        calling: (npc && npc.calling) || '',
        task,
        reasonKey: rKey,
        detail: reasonText,
        pos: normPos
      };
      if (hasDiag) {
        payload.from = fromPos;
        payload.to = toPos;
        payload.failReason = failReason;
        payload.nodesExpanded = nodesExpanded;
        payload.nodeCap = nodeCap;
        payload.goalTile = goalTile;
      }
      Sim.Logger.record('TASK_BLOCKED', msg, payload, this);
    }
    return true;
  }

  addLog(text, category = '', meta = null) {
    if (!text) return null;
    if (category !== 'blockers' && Sim.isRoutineRotSpam && Sim.isRoutineRotSpam(text)) return null;
    const normCat = Sim.classifyChronicleCategory(text, category);
    let pos = null;
    if (meta && Array.isArray(meta.pos) && meta.pos.length >= 2) {
      pos = [meta.pos[0] | 0, meta.pos[1] | 0];
    } else {
      const m = /\((\d+)\s*,\s*(\d+)\)/.exec(text);
      if (m) {
        pos = [Number(m[1]), Number(m[2])];
      }
    }
    const npcId = (meta && meta.npcId) ? (meta.npcId | 0) : 0;
    const timeStr = this.getTimeString();
    const dedupeKey = Sim.getBuildDecayTemplate(text, normCat);

    // v1.0.3: Collapse repetitive build/decay/burn spam within 150 ticks into a single xN entry!
    if (dedupeKey) {
      for (let i = 0; i < this.chronicle.length; i++) {
        const prev = this.chronicle[i];
        if ((this.tickCount - prev.lastTick) > 150) break;
        if (prev.category === 'build' && prev.dedupeKey === dedupeKey) {
          prev.repeatCount = (prev.repeatCount || 1) + 1;
          prev.lastTick = this.tickCount;
          prev.timeStr = timeStr;
          prev.text = text;
          if (pos) prev.pos = pos;
          if (npcId) prev.npcId = npcId;
          if (i > 0) {
            this.chronicle.splice(i, 1);
            this.chronicle.unshift(prev);
          }
          if (this._chronicleListener) {
            this._chronicleListener(prev, true, null);
          } else if (this._externalLogCb) {
            this._externalLogCb(text, normCat, prev, true);
          }
          return prev;
        }
      }
    }

    const entry = {
      id: ++this._nextChronicleId,
      tick: this.tickCount,
      lastTick: this.tickCount,
      timeStr,
      text,
      category: normCat,
      pos,
      npcId,
      vignetteId: (meta && meta.vignetteId) ? (meta.vignetteId | 0) : 0,
      repeatCount: 1,
      dedupeKey
    };

    this.chronicle.unshift(entry);
    let evicted = null;
    if (this.chronicle.length > this.maxChronicle) {
      evicted = this.chronicle.pop();
    }

    if (this._chronicleListener) {
      this._chronicleListener(entry, false, evicted);
    } else if (this._externalLogCb) {
      this._externalLogCb(text, normCat, entry, false);
    }
    return entry;
  }

  seedInitialAcquaintanceJitter(npcs) {
    if (!Array.isArray(npcs) || npcs.length < 2) return 0;
    let seeded = 0;
    for (let i = 0; i < npcs.length; i++) {
      const a = npcs[i];
      if (!a || !a.alive || a.isCommonfolk || (a.getStage && a.getStage() === 'Child')) continue;
      for (let j = i + 1; j < npcs.length; j++) {
        const b = npcs[j];
        if (!b || !b.alive || b.isCommonfolk || (b.getStage && b.getStage() === 'Child')) continue;
        const lo = a.id < b.id ? a.id : b.id;
        const hi = a.id < b.id ? b.id : a.id;
        const h = (((lo * 73856093) ^ (hi * 19349663)) >>> 0) & 0xFFFF;
        // Tiny deterministic offset (-0.06..+0.09) to break Day-4 lockstep courtship symmetry
        const delta = ((h % 151) - 60) / 1000;
        if (a.trust && a.trust[b.id] === undefined) a.trust[b.id] = delta;
        if (b.trust && b.trust[a.id] === undefined) b.trust[a.id] = delta;
        seeded++;
      }
    }
    return seeded;
  }

  recordDeath(causeKey, ageDays, npcName = '') {
    if (this.stats.deaths[causeKey] !== undefined) {
      this.stats.deaths[causeKey]++;
    }
    if (causeKey === 'starvation' && this.stats) {
      this.stats.lastStarvationDay = this.day;
    }
    this.stats.totalDeaths++;
    this.stats.sumDeathAge += (ageDays || 0);
    if (npcName) {
      this.recentDeathsByName[npcName] = this.day;
    }
  }

  transferDeceasedOwnership(deadNpc, npcs = null, log = null) {
    if (!deadNpc) return 0;
    if (deadNpc.name) {
      this.recentDeathsByName[deadNpc.name] = this.day;
    }
    const roster = npcs || this._npcsRef;
    const emitLog = (typeof log === 'function') ? log : (this.addLog ? this.addLog.bind(this) : null);
    // v2.9.3: Return forged Tier 2 tools to nearest Armory Rack so improved tooling stays in circulation
    if ((deadNpc.tool === 'iron_axe' || deadNpc.tool === 'iron_blade') && this._armoryRacks && this._armoryRacks.length > 0) {
      let bestRack = null;
      let bestRD = 1e9;
      for (let ri = 0; ri < this._armoryRacks.length; ri++) {
        const rp = this._armoryRacks[ri];
        if (!rp || !this.inBounds(rp.x, rp.y)) continue;
        const rt = this.grid[rp.y][rp.x];
        if (!rt || !rt.armory || rt.onFire) continue;
        const d = Math.abs(rp.x - (deadNpc.x || 0)) + Math.abs(rp.y - (deadNpc.y || 0));
        if (d < bestRD) { bestRD = d; bestRack = rt.armory; }
      }
      if (bestRack) {
        if (deadNpc.tool === 'iron_axe') bestRack.ironAxes = (bestRack.ironAxes || 0) + 1;
        else bestRack.ironBlades = (bestRack.ironBlades || 0) + 1;
      }
    }
    const deadEid = (deadNpc.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(deadNpc.homeRoomId) : 0;
    const deadEst = (deadEid > 0 && this.getEstateById) ? this.getEstateById(deadEid) : null;
    const isResidentialEst = Boolean(
      deadEst && (this.isResidentialEstate ? this.isResidentialEstate(deadEst) : !Sim.isCivicEstate(deadEst))
    );

    let heir = null;
    let heirId = 0;
    let pendingYouthHeir = null;
    const isCriminalVacancy = Boolean(deadNpc.isExiled || deadNpc.isCondemned);
    const tierDesc = (this.getEstateTierName && deadEst) ? this.getEstateTierName(deadEst) : (deadEst && deadEst.isStoneManor ? 'Stone Manor' : 'Estate');
    const isMultiOrManor = Boolean(deadEst && (deadEst.isStoneManor || (deadEst.roomCount || 1) >= 2));

    if (roster && !isCriminalVacancy) {
      // 1. Living spouse first
      const spId = deadNpc.partnerId || deadNpc.spouseId || 0;
      if (spId > 0) {
        const sp = roster[spId - 1];
        if (sp && sp.alive && !sp.isOffMap && !sp.isExiled && !sp.isImprisoned && !sp.isCondemned) {
          heir = sp;
        }
      }
      // 2. Oldest living adult child; if only Youth children exist, record pendingHeirId on estate
      if (!heir) {
        let bestAdultKid = null;
        let bestYouthKid = null;
        for (let i = 0; i < roster.length; i++) {
          const cand = roster[i];
          if (!cand || !cand.alive || cand === deadNpc || cand.isOffMap || cand.isExiled || cand.isImprisoned || cand.isCondemned) continue;
          const isChild = (deadNpc.childIds && deadNpc.childIds.indexOf(cand.id) !== -1) ||
                          (cand.parentIds && (cand.parentIds[0] === deadNpc.id || cand.parentIds[1] === deadNpc.id));
          if (!isChild) continue;
          const isYouth = cand.getStage ? (cand.getStage() === 'Child') : ((cand.ageDays || 0) < 12);
          if (!isYouth) {
            if (!bestAdultKid || (cand.ageDays || 0) > (bestAdultKid.ageDays || 0) ||
                ((cand.ageDays || 0) === (bestAdultKid.ageDays || 0) && cand.id < bestAdultKid.id)) {
              bestAdultKid = cand;
            }
          } else {
            if (!bestYouthKid || (cand.ageDays || 0) > (bestYouthKid.ageDays || 0) ||
                ((cand.ageDays || 0) === (bestYouthKid.ageDays || 0) && cand.id < bestYouthKid.id)) {
              bestYouthKid = cand;
            }
          }
        }
        if (bestAdultKid) heir = bestAdultKid;
        else if (bestYouthKid && isResidentialEst && deadEst) pendingYouthHeir = bestYouthKid;
      }
      // 3. Living co-resident kin / housemate in the same estate/room
      if (!heir && !pendingYouthHeir && deadEid > 0) {
        let bestMate = null;
        let bestRank = -1;
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (!o || !o.alive || o === deadNpc || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned) continue;
          const oEid = (o.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(o.homeRoomId) : 0;
          if (oEid !== deadEid && o.homeRoomId !== deadNpc.homeRoomId) continue;
          const sameClan = (deadNpc.clanId > 0 && o.clanId === deadNpc.clanId) ? 2 : 0;
          const isAdult = (o.getStage && o.getStage() !== 'Child') ? 1 : 0;
          const rank = sameClan + isAdult;
          if (!bestMate || rank > bestRank || (rank === bestRank && (o.ageDays || 0) > (bestMate.ageDays || 0))) {
            bestMate = o;
            bestRank = rank;
          }
        }
        if (bestMate) heir = bestMate;
      }
      // 4. Closest living high-trust clan kin (for multi-room estates / Stone Manors)
      if (!heir && !pendingYouthHeir && isResidentialEst && deadEst && isMultiOrManor && deadNpc.clanId > 0) {
        let bestClanKin = null;
        let bestClanScore = -9999;
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (!o || !o.alive || o === deadNpc || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned) continue;
          if (o.clanId !== deadNpc.clanId || o.isCommonfolk) continue;
          if (o.getStage && o.getStage() === 'Child') continue;
          const tDead = (deadNpc.getTrust ? deadNpc.getTrust(o.id) : 0);
          const tKin = (o.getTrust ? o.getTrust(deadNpc.id) : 0);
          const combinedTrust = tDead + tKin;
          if (Math.max(tDead, tKin) < 0.15 && combinedTrust < 0.25) continue;
          const dist = Math.abs((o.x || 0) - (deadNpc.x || 0)) + Math.abs((o.y || 0) - (deadNpc.y || 0));
          const score = combinedTrust * 40 - dist * 0.25 + (o.hasTrait && o.hasTrait('turf_builder') ? 6 : 0);
          if (score > bestClanScore) {
            bestClanScore = score;
            bestClanKin = o;
          }
        }
        if (bestClanKin) heir = bestClanKin;
      }
    }

    if (heir) heirId = heir.id;

    // Transfer or vacate residential estate deterministically
    if (isResidentialEst && deadEst) {
      let hasOtherLivingResident = false;
      if (roster) {
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (!o || !o.alive || o === deadNpc || o.isOffMap || o.isExiled || o.isCondemned || o.isImprisoned) continue;
          if (o.homeRoomId > 0 && this.getEstateIdForRoom(o.homeRoomId) === deadEid) {
            hasOtherLivingResident = true;
            break;
          }
        }
      }

      if (heir) {
        const heirEid = (heir.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(heir.homeRoomId) : 0;
        if (heirEid !== deadEid && this.assignNpcToEstate && this.findEstateFloorTile) {
          const shouldMoveIn = heirEid <= 0 ||
            !this.compareEstatesForConsolidation ||
            this.compareEstatesForConsolidation(deadEid, heirEid) >= 0;
          if (shouldMoveIn) {
            const spot = this.findEstateFloorTile(deadEst);
            if (spot) {
              this.assignNpcToEstate(heir, deadEst, spot.room, spot.fx, spot.fy, roster);
              if (heirEid > 0 && this.releaseVacatedEstateIfEmpty) {
                this.releaseVacatedEstateIfEmpty(heirEid, roster, emitLog);
              }
            }
          }
        }
        // Reassign bed/storage ownership inside the estate from deceased to heir
        if (deadEst.roomIds && this.getRoomById) {
          for (let ri = 0; ri < deadEst.roomIds.length; ri++) {
            const rm = this.getRoomById(deadEst.roomIds[ri]);
            if (!rm) continue;
            for (let y = rm.minY; y <= rm.maxY; y++) {
              const row = this.grid[y];
              if (!row) continue;
              for (let x = rm.minX; x <= rm.maxX; x++) {
                const t = row[x];
                if (!t || !t.isIndoors || t.roomId !== rm.id) continue;
                if (t.bedOwnerId === deadNpc.id) t.bedOwnerId = (heirId > 0 && heir && heir.alive && !heir.isExiled) ? heirId : 0;
                if (t.storage && t.storage.ownerId === deadNpc.id) t.storage.ownerId = heirId;
              }
            }
          }
        }
        if (this.clearEstateVacancyState) {
          this.clearEstateVacancyState(deadEid);
        } else {
          deadEst.isVacant = false;
          deadEst.vacantSinceDay = 0;
          deadEst.derelictForSalvage = false;
        }
        deadEst.pendingHeirId = 0;
        deadEst.ownerId = heirId;
        if (!Array.isArray(deadEst.owners)) deadEst.owners = [];
        deadEst.owners = deadEst.owners.filter((id) => id !== deadNpc.id);
        if (deadEst.owners.indexOf(heirId) === -1) deadEst.owners.push(heirId);
        const hist = this.estateHistory && this.estateHistory[deadEid];
        if (hist) {
          hist.isVacant = false;
          hist.vacantSinceDay = 0;
          hist.derelictForSalvage = false;
          hist.pendingHeirId = 0;
          hist.ownerId = heirId;
          hist.owners = deadEst.owners.slice();
        }
        this._estateResCacheTick = -999;
        if (emitLog) {
          const cx = (deadEst.minX + deadEst.maxX) >> 1;
          const cy = (deadEst.minY + deadEst.maxY) >> 1;
          emitLog(`${heir.name} inherited ${deadNpc.name}'s ${tierDesc} (${this.getEstateDisplayName ? this.getEstateDisplayName(deadEid, roster) : `Estate #${deadEid}`}).`, 'life', {
            pos: [cx, cy],
            npcId: heir.id,
            vignetteId: null
          });
        }
        // Contested Claims on Multi-Room Estates / Stone Manors
        if (isMultiOrManor && roster) {
          for (let i = 0; i < roster.length; i++) {
            const rival = roster[i];
            if (!rival || !rival.alive || rival === deadNpc || rival === heir || rival.isOffMap || rival.isExiled || rival.isImprisoned) continue;
            if (rival.getStage && rival.getStage() === 'Child') continue;
            const isAdultChild = (deadNpc.childIds && deadNpc.childIds.indexOf(rival.id) !== -1) ||
                                 (rival.parentIds && (rival.parentIds[0] === deadNpc.id || rival.parentIds[1] === deadNpc.id));
            const isClanKin = deadNpc.clanId > 0 && rival.clanId === deadNpc.clanId && !rival.isCommonfolk;
            if (!isAdultChild && !isClanKin) continue;
            const intense = Boolean(rival.hasTrait && (rival.hasTrait('turf_builder') || rival.hasTrait('vengeful') || rival.hasTrait('covetous')));
            const drop = intense ? -0.38 : -0.22;
            if (rival.adjustTrust) rival.adjustTrust(heir.id, drop);
            if (rival.addJournal) rival.addJournal(this, `Resented ${heir.name} inheriting ${deadNpc.name}'s ${tierDesc}`);
            if (intense || (rival.getTrust && rival.getTrust(heir.id) <= -0.35)) {
              const rivalEid = (rival.homeRoomId > 0 && this.getEstateIdForRoom) ? this.getEstateIdForRoom(rival.homeRoomId) : 0;
              if (rival.turfFeuds) rival.turfFeuds[heir.id] = this.day;
              if (heir.turfFeuds) heir.turfFeuds[rival.id] = this.day;
              if (this.feudPairs && rivalEid > 0 && rivalEid !== deadEid) {
                const pk = `${Math.min(rivalEid, deadEid)}:${Math.max(rivalEid, deadEid)}`;
                this.feudPairs[pk] = this.day;
              }
              if (rival.triggerTerritoryFeud && rivalEid !== deadEid) {
                rival.triggerTerritoryFeud(this, roster, deadEid, (deadEst.minX + deadEst.maxX) >> 1, (deadEst.minY + deadEst.maxY) >> 1, emitLog);
              }
              if (emitLog) {
                emitLog(`CONTESTED INHERITANCE! ${rival.name} resented ${heir.name} inheriting ${deadNpc.name}'s ${tierDesc}!`, 'drama', {
                  pos: [(deadEst.minX + deadEst.maxX) >> 1, (deadEst.minY + deadEst.maxY) >> 1],
                  npcId: rival.id,
                  vignetteId: null
                });
              }
            }
          }
        }
        // Immediate squatter collision check if heir is nearby
        if (this.findEstateSquatter && heir.confrontEstateSquatter) {
          const sq = this.findEstateSquatter(deadEid, roster, heir.id);
          if (sq && (Math.abs((heir.x || 0) - sq.x) + Math.abs((heir.y || 0) - sq.y)) <= 10) {
            heir.confrontEstateSquatter(this, deadEst, sq, roster, emitLog);
          }
        }
      } else if (pendingYouthHeir) {
        deadEst.pendingHeirId = pendingYouthHeir.id;
        deadEst.ownerId = 0;
        deadEst.owners = Array.isArray(deadEst.owners) ? deadEst.owners.filter((id) => id !== deadNpc.id) : [];
        if (!hasOtherLivingResident) {
          deadEst.isVacant = true;
          deadEst.vacantSinceDay = 0;
          deadEst.derelictForSalvage = false;
        }
        const hist = this.estateHistory && this.estateHistory[deadEid];
        if (hist) {
          hist.pendingHeirId = pendingYouthHeir.id;
          hist.ownerId = 0;
          hist.owners = deadEst.owners.slice();
          if (!hasOtherLivingResident) {
            hist.isVacant = true;
            hist.vacantSinceDay = 0;
            hist.derelictForSalvage = false;
          }
        }
        this._estateResCacheTick = -999;
        if (emitLog) {
          const cx = (deadEst.minX + deadEst.maxX) >> 1;
          const cy = (deadEst.minY + deadEst.maxY) >> 1;
          emitLog(`${this.getEstateDisplayName ? this.getEstateDisplayName(deadEid, roster) : `Estate #${deadEid}`} held in trust for Youth heir ${pendingYouthHeir.name}.`, 'life', {
            pos: [cx, cy],
            npcId: pendingYouthHeir.id,
            vignetteId: null
          });
        }
      } else if (!hasOtherLivingResident && this.markEstateVacant) {
        deadEst.pendingHeirId = 0;
        const hist = this.estateHistory && this.estateHistory[deadEid];
        if (hist) hist.pendingHeirId = 0;
        this.markEstateVacant(deadEid, roster, emitLog, 'death');
      }
    }

    const stores = this._storageTiles || [];
    for (let si = 0; si < stores.length; si++) {
      const sp = stores[si];
      if (!this.inBounds(sp.x, sp.y)) continue;
      const st = this.grid[sp.y][sp.x].storage;
      if (st && st.ownerId === deadNpc.id) {
        st.ownerId = heirId;
      }
    }
    // Register any unfinished build plot held by the deceased as a salvageable abandoned site
    if (deadNpc.homeProject && this.registerAbandonedSite) {
      this.registerAbandonedSite(deadNpc.homeProject, deadNpc.id, 'owner_dead', roster);
    }
    this.cleanupDeadOrExiledNpcRefs(deadNpc.id, roster, false, heirId);
    return heirId;
  }

  cleanupDeadOrExiledNpcRefs(npcId, roster = null, isExileOnly = false, heirId = 0) {
    if (!npcId || npcId <= 0) return;
    const list = roster || this._npcsRef || [];
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o || o.id === npcId || !o.alive) continue;
      if (o.combatTargetId === npcId) {
        o.combatTargetId = 0;
        o.combatTimer = 0;
        o._lethalFightTargetId = 0;
      }
      if (o._lethalFightTargetId === npcId) o._lethalFightTargetId = 0;
      if (o.healTargetId === npcId) {
        o.healTargetId = 0;
        o.healLockUntil = 0;
      }
      if (o.pursuitTargetId === npcId) o.pursuitTargetId = 0;
      if (o.arrestTargetId === npcId) o.arrestTargetId = 0;
      if (o.detainedById === npcId) {
        o.detainedById = 0;
        o._escortTicks = 0;
      }
      if (o.escortPrisonerId === npcId) {
        o.escortPrisonerId = 0;
        o._escortTicks = 0;
      }
      if (o._guardingVipId === npcId) {
        o._guardingVipId = 0;
        o._guardVipUntil = 0;
      }
      if (o.vendettaTargetId === npcId) o.vendettaTargetId = 0;
      if (o._huntingExileId === npcId) {
        o._huntingExileId = 0;
        o._huntingExileUntil = 0;
      }
      if (o._stalkTargetId === npcId) {
        o._stalkTargetId = 0;
        o._stalkTetherUntil = 0;
      }
      if (o._courtTargetId === npcId) {
        o._courtTargetId = 0;
        o._courtingUntil = 0;
      }
      if (o._comfortTargetId === npcId) o._comfortTargetId = 0;
      if (o._lobbyTargetId === npcId) {
        o._lobbyTargetId = 0;
        o._lobbyUntil = 0;
        o._lobbyIssue = null;
      }
      if (o._shadowTargetId === npcId) {
        o._shadowTargetId = 0;
        o._shadowUntil = 0;
      }
      if (o._profileTargetId === npcId) o._profileTargetId = 0;
      if (o._gaolRationTargetId === npcId) o._gaolRationTargetId = 0;
      if (o._rationDeliveryClaimedBy === npcId) {
        o._rationDeliveryClaimedBy = 0;
        o._rationDeliveryClaimUntil = 0;
      }
      if (o.convoPartnerId === npcId) {
        o.convoPartnerId = 0;
        o.convoFrames = 0;
      }
    }

    if (this.exileAlertTargetId === npcId) {
      this.exileAlertTimer = Math.min(this.exileAlertTimer || 0, 20);
      this.exileAlertTargetId = 0;
    }
    if (this.watchDispatchTargetId === npcId) {
      this.watchDispatchTargetId = 0;
      if (this.watchDispatchKind !== 'crime_scene') {
        this.watchDispatchUntil = 0;
      }
    }

    // Clean or transfer specialist prop & storage ownership fields via O(K) registries
    const replacementOwner = heirId > 0 ? heirId : 0;
    // v3.3.3: Never hand Morgue Slab ownership to a non-Gravetender heir; release claims for a successor Undertaker
    if (this.releaseUndertakerClaims) {
      this.releaseUndertakerClaims(npcId, list);
    }
    // v3.4.0: Trigger Office Caucus if a sector manager dies or is exiled
    if (this.onSectorManagerLost) {
      this.onSectorManagerLost(npcId, list, this.log);
    }
    if (this._armoryRacks) {
      for (let i = 0; i < this._armoryRacks.length; i++) {
        const p = this._armoryRacks[i];
        const t = this.inBounds(p.x, p.y) ? this.grid[p.y][p.x] : null;
        if (!t) continue;
        if (t.armory && t.armory.ownerId === npcId) t.armory.ownerId = replacementOwner;
        if (t.armoryOwnerId === npcId) t.armoryOwnerId = replacementOwner;
        if (t.forgeOwnerId === npcId) t.forgeOwnerId = replacementOwner;
      }
    }
    const forgeRegs = [this._bloomeries, this._anvils, this._forgeLedgers];
    for (let r = 0; r < forgeRegs.length; r++) {
      const reg = forgeRegs[r];
      if (!reg) continue;
      for (let i = 0; i < reg.length; i++) {
        const p = reg[i];
        const t = this.inBounds(p.x, p.y) ? this.grid[p.y][p.x] : null;
        if (!t) continue;
        if (t.forgeOwnerId === npcId) {
          t.forgeOwnerId = replacementOwner;
          if (!replacementOwner && r === 2 && !t.orphanedSinceTick) t.orphanedSinceTick = this.tickCount;
        }
      }
    }
    const ledgerRegs = [this._caseLedgers, this._seedLedgers, this._forgeLedgers, this._alchemyLedgers];
    for (let r = 0; r < ledgerRegs.length; r++) {
      const reg = ledgerRegs[r];
      if (!reg) continue;
      for (let i = 0; i < reg.length; i++) {
        const p = reg[i];
        const t = this.inBounds(p.x, p.y) ? this.grid[p.y][p.x] : null;
        if (!t) continue;
        if (t.ledgerOwnerId === npcId) t.ledgerOwnerId = replacementOwner;
        if (t.ledgerAuthorId === npcId) t.ledgerAuthorId = replacementOwner;
        if (t.alchemyOwnerId === npcId) t.alchemyOwnerId = replacementOwner;
      }
    }
    const alchRegs = [this._alembics, this._apothecaryShelves];
    for (let r = 0; r < alchRegs.length; r++) {
      const reg = alchRegs[r];
      if (!reg) continue;
      for (let i = 0; i < reg.length; i++) {
        const p = reg[i];
        const t = this.inBounds(p.x, p.y) ? this.grid[p.y][p.x] : null;
        if (!t) continue;
        if (t.alchemyOwnerId === npcId) {
          t.alchemyOwnerId = replacementOwner;
          if (!replacementOwner && !t.orphanedSinceTick) t.orphanedSinceTick = this.tickCount;
        }
        if (t.apothecary && t.apothecary.ownerId === npcId) {
          t.apothecary.ownerId = replacementOwner;
        }
      }
    }
    if (this._storageTiles) {
      for (let i = 0; i < this._storageTiles.length; i++) {
        const p = this._storageTiles[i];
        const t = this.inBounds(p.x, p.y) ? this.grid[p.y][p.x] : null;
        if (t && t.storage && t.storage.ownerId === npcId && (isExileOnly || !replacementOwner)) {
          t.storage.ownerId = replacementOwner;
        }
      }
    }
    // v2.9.5: Clear lingering bedOwnerId & fishTrap.ownerId (and any un-indexed dead/exiled owner) on death/exile
    const validHeir = Boolean(!isExileOnly && replacementOwner > 0);
    for (let gy = 0; gy < this.h; gy++) {
      const row = this.grid[gy];
      if (!row) continue;
      for (let gx = 0; gx < this.w; gx++) {
        const t = row[gx];
        if (!t) continue;
        if (t.bedOwnerId === npcId) t.bedOwnerId = 0;
        if (t.fishTrap && t.fishTrap.ownerId === npcId) t.fishTrap.ownerId = validHeir ? replacementOwner : 0;
      }
    }
    if (this.council) {
      if (this.council.reeveId === npcId) this.council.reeveId = 0;
      if (this.council.wardenId === npcId) this.council.wardenId = 0;
      if (this.council.stewardId === npcId) this.council.stewardId = 0;
    }
    if (this.tavern && this.tavern.keeperId === npcId) {
      this.tavern.keeperId = 0;
    }
    if (this.onSpecialistVacancyCheck) {
      this.onSpecialistVacancyCheck(list, this.log);
    }
  }

  recordBubble(categoryKey) {
    if (!categoryKey) return;
    this.stats.bubbleCounts[categoryKey] = (this.stats.bubbleCounts[categoryKey] || 0) + 1;
  }

  generateMap(requestedArchetype = 'random') {
    this._generatingMap = true;
    const T = Sim.CONFIG.TILES;
    const archList = (Sim.CONFIG && Sim.CONFIG.MAP_ARCHETYPES) || [{ id: 'classic_valley', name: 'Classic River Valley' }];
    let chosenArch = '';
    if (requestedArchetype && requestedArchetype !== 'random') {
      for (let i = 0; i < archList.length; i++) {
        if (archList[i].id === requestedArchetype) {
          chosenArch = archList[i].id;
          break;
        }
      }
    }
    if (!chosenArch) {
      chosenArch = archList[Math.floor(Math.random() * archList.length)].id;
    }
    this.mapArchetype = chosenArch;
    if (this.riverY) this.riverY.fill(-1);
    this.grid = [];
    if (this.trafficGrid) this.trafficGrid.fill(0);
    if (this.roadGrid) this.roadGrid.fill(0);
    if (this.roadBuiltDayGrid) this.roadBuiltDayGrid.fill(0);
    this._roadSkipUntil = Object.create(null);
    if (this.fireSmolderGrid) this.fireSmolderGrid.fill(0);
    if (this.fireDampGrid) this.fireDampGrid.fill(0);
    this.mootQuenchFlasks = 0;
    if (this.cemeteryGrid) this.cemeteryGrid.fill(0);
    if (this.crimeHeatGrid) this.crimeHeatGrid.fill(0);
    if (this.ambientClutterGrid) this.ambientClutterGrid.fill(0);
    this.laundryLines = [];
    this._nextLaundryLineId = 1;
    this.intersectionAnchors = [];
    this._nextIntersectionAnchorId = 1;
    if (this.storyMarkers) {
      for (let i = 0; i < this.storyMarkers.length; i++) this.storyMarkers[i].active = false;
    }
    this._storyMarkerHead = 0;
    this._lastMigrationDay = -99;
    this._lastCommonerMigrationDay = 0;
    this.stats.dirtPaths = 0;
    this.stats.cobbleRoads = 0;
    this.abandonedSites = [];
    this._nextAbandonedSiteId = 1;
    this.civicSiteCooldowns = [];
    this.gaolEstateId = 0;
    this.gaol = null;
    this.gaolProject = null;
    this.tavernEstateId = 0;
    this.tavern = null;
    this._roomsRevision = 0;
    this.tavernProject = null;
    this.tavernCharterPassed = false;
    this.tavernCharterCooldownUntilDay = 0;
    this.lastTavernVote = null;
    this.tavernAle = 0;
    this.tavernAleCap = 60;
    this.mootEstateId = 0;
    this.mootHall = null;
    this.mootHallProject = null;
    this.guildhallEstateId = 0;
    this.guildhall = null;
    this.guildhallProject = null;
    this.townMootPoint = null;
    this.activeVoteSession = null;
    this._nextVoteSessionId = 1;
    this.lastMootSummary = null;
    this.activeTribunalHearing = null;
    this.boardingHalls = [];
    this.boardingHallProject = null;
    this.cemetery = null;
    this.cairnBlockedAnnexCount = 0;
    this.lastCemeteryVote = null;
    this._activeCairns = [];
    this.initTileRegistries();
    if (this._vipIds) this._vipIds.fill(0);
    if (this._vipThreatLevel) this._vipThreatLevel.fill(0);
    this._vipCount = 0;
    this._vipCacheTick = -1;
    this._lastBlacksmithEurekaDay = -99;
    this._lastAlchemistEurekaDay = -99;
    // v3.5.0 / v3.5.1: Special Guests, Pet Companions, Cult Dark Smite & Secret Codex tracking
    this.seenSpecialGuests = Object.create(null);
    this.crossroadsWavesWithoutGuest = 0;
    this.unlockedBowlingProp = false;
    this.darkSmiteCooldownUntil = 0;
    this.pets = [];
    this._nextPetId = 1;
    this.webTraps = [];
    this.relicHoles = [];
    this.lightningProsthetics = 0;
    this._awakenedDisciplines = Object.create(null);
    this._activeGuests = [];
    this._activeGuestById = Object.create(null);
    this._activeGuestCount = 0;
    this._activeGuestTick = -1;
    this.alchemyFormulas = { poultice: false, frostTonic: false, calmingDraught: false, quenchFlask: false };
    this.societies = [];
    this.nextSocietyId = 1;
    this._syndicateExileTruceUntil = 0;
    this._syndicateReformCdUntilDay = 0;
    this._cultReformCdUntilDay = 0;
    this.activeFuneral = null;
    this._reinterringCairn = false;
    this.pendingPariahBurials = [];
    this.council = this.createCouncilState();
    this.outlands = [];
    this.exileAlertTimer = 0;
    this.exileAlertTargetId = 0;
    this.watchDispatchKind = '';
    this.watchDispatchTargetId = 0;
    this.watchDispatchCaseId = 0;
    this.watchDispatchX = -1;
    this.watchDispatchY = -1;
    this.watchDispatchUntil = 0;
    this.watchDispatchReporterId = 0;
    this.hunterComplaints = [];
    this._nextHunterComplaintId = 1;
    this._wildStepOut = { x: 0, y: 0 };
    this._specCovTick = -1;

    this.recentClosedCases = [];
    this.recentAutopsies = [];
    for (let y = 0; y < this.h; y++) {
      const row = [];
      for (let x = 0; x < this.w; x++) {
        row.push(this.createTile(T.GRASS));
      }
      this.grid.push(row);
    }

    const W = this.w;
    const H = this.h;
    const carveDisc = (cx, cy, r, tileDef) => {
      const rr = r * r;
      const y0 = Math.max(0, Math.floor(cy - r));
      const y1 = Math.min(H - 1, Math.ceil(cy + r));
      const x0 = Math.max(0, Math.floor(cx - r));
      const x1 = Math.min(W - 1, Math.ceil(cx + r));
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          if (dx * dx + dy * dy <= rr) {
            this.setTile(x, y, tileDef);
          }
        }
      }
    };
    const carveOrganicChannel = (x0, y0, x1, y1, rBase, amp, freq, phase, tileDef = T.WATER) => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      const steps = Math.ceil(len * 1.4);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const env = Math.sin(t * Math.PI);
        const wobble = Math.sin(t * Math.PI * freq + phase) * amp * env;
        const cx = x0 + dx * t + nx * wobble;
        const cy = y0 + dy * t + ny * wobble;
        const r = Math.max(1.0, rBase + Math.sin(t * Math.PI * 2.3 + phase * 0.7) * 0.35);
        carveDisc(cx, cy, r, tileDef);
      }
    };

    const ridgePoints = [];
    if (chosenArch === 'confluence') {
      const jx = Math.round(W * (0.48 + Math.random() * 0.08));
      const jy = Math.round(H * (0.44 + Math.random() * 0.12));
      const nwY = Math.round(H * (0.16 + Math.random() * 0.12));
      const swY = Math.round(H * (0.72 + Math.random() * 0.12));
      const eastY = Math.round(H * (0.44 + Math.random() * 0.12));
      carveOrganicChannel(-1, nwY, jx, jy, 1.35, 3.2, 2.0, Math.random() * 6.28, T.WATER);
      carveOrganicChannel(-1, swY, jx, jy, 1.35, 3.2, 2.0, Math.random() * 6.28, T.WATER);
      carveOrganicChannel(jx, jy, W, eastY, 1.95, 3.8, 2.1, Math.random() * 6.28, T.WATER);
      carveDisc(jx, jy, 2.6, T.WATER);
    } else if (chosenArch === 'river_isle') {
      const entryY = Math.round(H * (0.46 + Math.random() * 0.08));
      const exitY = Math.round(H * (0.46 + Math.random() * 0.08));
      const splitX = Math.round(W * (0.20 + Math.random() * 0.04));
      const joinX = Math.round(W * (0.76 + Math.random() * 0.04));
      const northPeakY = Math.round(H * (0.17 + Math.random() * 0.04));
      const southPeakY = Math.round(H * (0.79 + Math.random() * 0.04));
      const phN = Math.random() * 6.28;
      const phS = Math.random() * 6.28;
      carveOrganicChannel(-1, entryY, splitX, entryY, 1.7, 2.0, 1.5, phN, T.WATER);
      carveOrganicChannel(joinX, exitY, W, exitY, 1.7, 2.0, 1.5, phS, T.WATER);
      for (let x = splitX; x <= joinX; x++) {
        const t = (x - splitX) / Math.max(1, joinX - splitX);
        const arch = Math.sin(t * Math.PI);
        const baseY = entryY + (exitY - entryY) * t;
        const yN = baseY - arch * (baseY - northPeakY) + Math.sin(t * Math.PI * 3 + phN) * 1.1 * arch;
        const yS = baseY + arch * (southPeakY - baseY) + Math.cos(t * Math.PI * 3 + phS) * 1.1 * arch;
        carveDisc(x, yN, 1.35, T.WATER);
        carveDisc(x, yS, 1.35, T.WATER);
      }
      // Guarantee clean dry heart island core
      const islMidX = (splitX + joinX) * 0.5;
      const islMidY = (entryY + exitY) * 0.5;
      for (let y = Math.floor(islMidY - 8); y <= Math.ceil(islMidY + 8); y++) {
        for (let x = Math.floor(islMidX - 15); x <= Math.ceil(islMidX + 15); x++) {
          if (this.inBounds(x, y) && this.grid[y][x].type === T.WATER) {
            this.setTile(x, y, T.GRASS);
          }
        }
      }
    } else if (chosenArch === 'oxbow_ns') {
      const ph1 = Math.random() * Math.PI * 2;
      const ph2 = Math.random() * Math.PI * 2;
      const amp1 = W * (0.14 + Math.random() * 0.04);
      for (let y = 0; y < H; y++) {
        const t = y / Math.max(1, H - 1);
        const bend = Math.sin(t * Math.PI * 2 + ph1);
        const cx = W * 0.50 + bend * amp1 + Math.cos(t * Math.PI * 3 + ph2) * 3.5;
        const r = Math.abs(bend) > 0.72 ? 2.0 : 1.55;
        carveDisc(cx, y, r, T.WATER);
      }
    } else if (chosenArch === 'lake_basin') {
      const lx = Math.round(W * (0.46 + Math.random() * 0.08));
      const ly = Math.round(H * (0.46 + Math.random() * 0.08));
      const rx = 12.5 + Math.random() * 2.5;
      const ry = 8.0 + Math.random() * 2.0;
      const p1 = Math.random() * 6.28;
      const p2 = Math.random() * 6.28;
      for (let y = Math.max(2, Math.floor(ly - ry - 4)); y <= Math.min(H - 3, Math.ceil(ly + ry + 4)); y++) {
        for (let x = Math.max(2, Math.floor(lx - rx - 4)); x <= Math.min(W - 3, Math.ceil(lx + rx + 4)); x++) {
          const dx = (x - lx) / rx;
          const dy = (y - ly) / ry;
          const ang = Math.atan2(dy, dx);
          const shore = 1.0 + 0.14 * Math.sin(ang * 3 + p1) + 0.09 * Math.cos(ang * 5 + p2);
          if (dx * dx + dy * dy <= shore * shore) {
            this.setTile(x, y, T.WATER);
          }
        }
      }
      // Winding inlet creek from North/West & outlet creek to South/East
      if (Math.random() < 0.5) {
        carveOrganicChannel(Math.round(lx - 8 + Math.random() * 16), -1, lx, Math.round(ly - ry * 0.6), 1.15, 4.0, 2.2, p1, T.WATER);
      } else {
        carveOrganicChannel(-1, Math.round(ly - 8 + Math.random() * 16), Math.round(lx - rx * 0.6), ly, 1.15, 4.0, 2.2, p1, T.WATER);
      }
      if (Math.random() < 0.5) {
        carveOrganicChannel(lx, Math.round(ly + ry * 0.6), Math.round(lx - 10 + Math.random() * 20), H, 1.35, 4.2, 2.2, p2, T.WATER);
      } else {
        carveOrganicChannel(Math.round(lx + rx * 0.6), ly, W, Math.round(ly - 8 + Math.random() * 16), 1.35, 4.2, 2.2, p2, T.WATER);
      }
    } else if (chosenArch === 'crag_pass') {
      const diag = Math.random() < 0.55;
      const sx = diag ? Math.round(W * (0.30 + Math.random() * 0.10)) : Math.round(W * (0.46 + Math.random() * 0.08));
      const ex = diag ? Math.round(W * (0.58 + Math.random() * 0.10)) : Math.round(sx + (Math.random() - 0.5) * 6);
      const ridgePh1 = Math.random() * Math.PI * 2;
      const ridgePh2 = Math.random() * Math.PI * 2;
      const numPasses = Math.random() < 0.5 ? 2 : 3;
      const passYs = numPasses === 2
        ? [Math.round(H * 0.30), Math.round(H * 0.70)]
        : [Math.round(H * 0.22), Math.round(H * 0.50), Math.round(H * 0.78)];
      const passHalfH = 3.5; // 7-8 tile wide walkable canyon passes
      const spineXAt = (y) => {
        const t = y / Math.max(1, H - 1);
        return sx + (ex - sx) * t + Math.sin(t * Math.PI * 2.2 + ridgePh1) * 3.0;
      };

      // 1. Stamp 2-3 thick, organic contiguous T.CLIFF highland massifs (5-9 tiles wide)
      for (let y = 0; y < H; y++) {
        let minPassDist = 999;
        for (let pi = 0; pi < passYs.length; pi++) {
          const pd = Math.abs(y - passYs[pi]);
          if (pd < minPassDist) minPassDist = pd;
        }
        if (minPassDist < passHalfH) continue;
        const t = y / Math.max(1, H - 1);
        const rcx = spineXAt(y);
        const baseHalfW = 2.8 + 1.2 * Math.sin(t * Math.PI * 4.5 + ridgePh2) + 0.6 * Math.cos(t * Math.PI * 7.0 + ridgePh1);
        const taper = minPassDist < passHalfH + 3.0 ? Math.max(0.45, (minPassDist - passHalfH + 0.8) / 3.8) : 1.0;
        const halfW = baseHalfW * taper;
        for (let x = Math.max(0, Math.floor(rcx - halfW - 1)); x <= Math.min(W - 1, Math.ceil(rcx + halfW + 1)); x++) {
          if (Math.abs(x - rcx) <= halfW) {
            this.setTile(x, y, T.CLIFF);
          }
        }
      }

      // 2. Cellular smoothing, re-punching wide canyon passes & sealing any hollow interior pockets
      const passZones = passYs.map((py) => ({ y: py, cx: Math.round(spineXAt(py)), halfH: 4, halfW: 9 }));
      this.smoothAndSealCliffs(passZones);

      // 3. Place 2-3 spring-fed ponds nestled against cliff coves/flanks (strictly clear of canyon passes!)
      const pondCount = 2 + (Math.random() < 0.5 ? 1 : 0);
      for (let p = 0; p < pondCount; p++) {
        const sideLeft = (p % 2 === 0);
        let py = Math.round(H * (0.16 + (p / Math.max(1, pondCount - 1)) * 0.66));
        // Nudge pond vertically away from canyon pass mouths
        for (let tries = 0; tries < 6; tries++) {
          let nearPass = false;
          for (let pi = 0; pi < passYs.length; pi++) {
            if (Math.abs(py - passYs[pi]) < 6) { nearPass = true; break; }
          }
          if (!nearPass) break;
          py = Math.max(6, Math.min(H - 7, py + (py < H * 0.5 ? 4 : -4)));
        }
        const rcx = spineXAt(py);
        const px = sideLeft
          ? Math.max(8, Math.round(rcx - 10 - Math.random() * 6))
          : Math.min(W - 9, Math.round(rcx + 10 + Math.random() * 6));
        const prx = 3.2 + Math.random() * 1.2;
        const pry = 2.2 + Math.random() * 0.8;
        for (let y = Math.max(2, Math.floor(py - pry - 1)); y <= Math.min(H - 3, Math.ceil(py + pry + 1)); y++) {
          for (let x = Math.max(2, Math.floor(px - prx - 1)); x <= Math.min(W - 3, Math.ceil(px + prx + 1)); x++) {
            if (this.grid[y][x].type === T.CLIFF) continue;
            const nd = ((x - px) / prx) ** 2 + ((y - py) / pry) ** 2;
            if (nd <= 1.0 + Math.sin(x * 1.1 + y * 0.9) * 0.18) {
              this.setTile(x, y, T.WATER);
            }
          }
        }
        const creekEndX = sideLeft ? Math.max(2, px - 8) : Math.min(W - 3, px + 8);
        const creekEndY = Math.max(3, Math.min(H - 4, py + Math.round((Math.random() - 0.5) * 10)));
        // Only carve creek away from cliffs & pass mouths
        for (let s = 0; s <= 12; s++) {
          const ft = s / 12;
          const cx = Math.round(px + (creekEndX - px) * ft);
          const cy = Math.round(py + (creekEndY - py) * ft + Math.sin(ft * Math.PI * 2) * 1.5);
          if (this.inBounds(cx, cy) && this.grid[cy][cx].type !== T.CLIFF) {
            this.setTile(cx, cy, T.WATER);
          }
        }
      }

      // 4. Final guarantee: re-punch wide canyon passes & seal any pockets created by ponds
      this.smoothAndSealCliffs(passZones);

      // 5. Collect talus skirt anchor points (1-2 tiles outside T.CLIFF base, clear of pass bottlenecks)
      for (let y = 3; y < H - 3; y++) {
        let inPassMouth = false;
        for (let pi = 0; pi < passYs.length; pi++) {
          if (Math.abs(y - passYs[pi]) <= 3) { inPassMouth = true; break; }
        }
        if (inPassMouth) continue;
        for (let x = 3; x < W - 3; x++) {
          if (this.grid[y][x].type !== T.GRASS) continue;
          let nearCliff = false;
          for (let dy = -2; dy <= 2 && !nearCliff; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              if (this.inBounds(x + dx, y + dy) && this.grid[y + dy][x + dx].type === T.CLIFF) {
                nearCliff = true;
                break;
              }
            }
          }
          if (nearCliff) ridgePoints.push([x, y]);
        }
      }
    } else {
      // Upgraded classic_valley: meandering E-W river with swells and a central dry sandbar/shoal
      let ry = Math.floor(H * (0.42 + Math.random() * 0.16));
      const ph = Math.random() * Math.PI * 2;
      const barCenterX = Math.round(W * (0.44 + Math.random() * 0.12));
      for (let x = 0; x < W; x++) {
        const wave = Math.sin((x / W) * Math.PI * 2.5 + ph) * 3.8;
        const localY = Math.max(7, Math.min(H - 8, Math.round(ry + wave)));
        const nearBar = Math.abs(x - barCenterX) <= 5;
        const halfW = nearBar ? 2 : (Math.sin((x / W) * Math.PI * 5 + ph) > 0.55 ? 2 : 1);
        for (let dy = -halfW; dy <= halfW; dy++) {
          if (this.inBounds(x, localY + dy)) this.setTile(x, localY + dy, T.WATER);
        }
        ry = Math.max(8, Math.min(H - 9, ry + (Math.random() < 0.12 ? (Math.random() < 0.5 ? -1 : 1) : 0)));
      }
      // Small dry sandbar/shoal where the river widens
      let barY = -1;
      let wSum = 0, wCnt = 0;
      for (let y = 0; y < H; y++) {
        if (this.grid[y][barCenterX].type === T.WATER) { wSum += y; wCnt++; }
      }
      if (wCnt > 0) barY = Math.round(wSum / wCnt);
      if (barY >= 4 && barY < H - 4) {
        for (let x = barCenterX - 3; x <= barCenterX + 2; x++) {
          for (let y = barY - 1; y <= barY; y++) {
            if (Math.abs(x - barCenterX) === 3 && y === barY) continue;
            if (this.inBounds(x, y)) this.setTile(x, y, (Math.abs(x - barCenterX) <= 1 ? T.GRASS : T.DIRT));
          }
        }
      }
    }

    // Subtle corner headland cliff outcrops on lake_basin, oxbow_ns, and confluence (far from central meadows & water)
    if (chosenArch === 'lake_basin' || chosenArch === 'oxbow_ns' || chosenArch === 'confluence') {
      const cornerSpots = [
        [Math.round(W * 0.10), Math.round(H * 0.12)],
        [Math.round(W * 0.90), Math.round(H * 0.12)],
        [Math.round(W * 0.10), Math.round(H * 0.88)],
        [Math.round(W * 0.90), Math.round(H * 0.88)]
      ];
      let placed = 0;
      const targetOutcrops = 1 + (Math.random() < 0.5 ? 1 : 0);
      for (let ci = cornerSpots.length - 1; ci > 0; ci--) {
        const j = Math.floor(Math.random() * (ci + 1));
        const tmp = cornerSpots[ci]; cornerSpots[ci] = cornerSpots[j]; cornerSpots[j] = tmp;
      }
      for (let ci = 0; ci < cornerSpots.length && placed < targetOutcrops; ci++) {
        const ox = cornerSpots[ci][0];
        const oy = cornerSpots[ci][1];
        if (Math.hypot(ox - W * 0.5, oy - H * 0.5) < 22) continue;
        let hasWater = false;
        for (let y = Math.max(0, oy - 4); y <= Math.min(H - 1, oy + 4) && !hasWater; y++) {
          for (let x = Math.max(0, ox - 5); x <= Math.min(W - 1, ox + 5); x++) {
            if (this.grid[y][x].type === T.WATER) { hasWater = true; break; }
          }
        }
        if (hasWater) continue;
        const rx = 3.0 + Math.random() * 1.5;
        const ry = 2.2 + Math.random() * 1.0;
        const ph = Math.random() * 6.28;
        for (let y = Math.max(1, Math.floor(oy - ry - 1)); y <= Math.min(H - 2, Math.ceil(oy + ry + 1)); y++) {
          for (let x = Math.max(1, Math.floor(ox - rx - 1)); x <= Math.min(W - 2, Math.ceil(ox + rx + 1)); x++) {
            const ang = Math.atan2((y - oy) / ry, (x - ox) / rx);
            const rMod = 1.0 + 0.18 * Math.sin(ang * 3 + ph);
            if (((x - ox) / rx) ** 2 + ((y - oy) / ry) ** 2 <= rMod * rMod) {
              this.setTile(x, y, T.CLIFF);
            }
          }
        }
        placed++;
      }
      if (placed > 0) this.smoothAndSealCliffs([]);
    }

    // Populate legacy riverY only for horizontal-ish river archetypes
    if (this.riverY) {
      if (chosenArch === 'classic_valley' || chosenArch === 'confluence' || chosenArch === 'river_isle') {
        for (let x = 0; x < W; x++) {
          let wSum = 0, wCnt = 0;
          for (let y = 0; y < H; y++) {
            if (this.grid[y][x].type === T.WATER) { wSum += y; wCnt++; }
          }
          this.riverY[x] = wCnt > 0 ? Math.round(wSum / wCnt) : (H >> 1);
        }
      } else {
        this.riverY.fill(-1);
      }
    }

    // Guarantee every major landmass sector (>= 20 tiles) is reachable via shallow stone fords
    this.ensureAllLandSectorsConnected();

    // Pick smart founding camp anchor BEFORE flora/mineral clustering so the clearing stays clean
    const anchor = this.findFoundingCampAnchor();
    this.spawnAnchorX = anchor.x;
    this.spawnAnchorY = anchor.y;

    // Biome micro-clustering (natural groves, bluff mineral clusters, fertile shoreline herbs & berries)
    this.populateBiomeFloraAndMinerals(chosenArch, ridgePoints);

    // Final safety clear on the immediate camp core so founders & future 11x7 Moot Hall always have breathing room
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const cx = this.spawnAnchorX + dx;
        const cy = this.spawnAnchorY + dy;
        if (!this.inBounds(cx, cy)) continue;
        const ct = this.grid[cy][cx];
        if (ct.type !== T.CLIFF && this.isHardNaturalObstacle(ct.type)) {
          this.setTile(cx, cy, T.GRASS);
        }
      }
    }
    this._generatingMap = false;
    if (this.rebuildUnlockedTileGrid) this.rebuildUnlockedTileGrid();
    this._landCompDirty = true;
    this.recalculateLandConnectivity();
    this.ensureStartingQuadrantResources();
    this.seedInitialWildlife();
    if (this.seedInitialFishShoals) this.seedInitialFishShoals();
  }

  smoothAndSealCliffs(passZones = []) {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    const snap = new Uint8Array(W * H);

    // 2 passes of cellular smoothing: fill 1-tile fissures, prune isolated 1-tile rock stubs
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < H; y++) {
        const rOff = y * W;
        for (let x = 0; x < W; x++) {
          snap[rOff + x] = this.grid[y][x].type === T.CLIFF ? 1 : 0;
        }
      }
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const tp = this.grid[y][x].type;
          if (tp === T.WATER) continue;
          let ortho = 0;
          if (snap[(y - 1) * W + x]) ortho++;
          if (snap[(y + 1) * W + x]) ortho++;
          if (snap[y * W + x - 1]) ortho++;
          if (snap[y * W + x + 1]) ortho++;
          let n8 = ortho;
          if (snap[(y - 1) * W + x - 1]) n8++;
          if (snap[(y - 1) * W + x + 1]) n8++;
          if (snap[(y + 1) * W + x - 1]) n8++;
          if (snap[(y + 1) * W + x + 1]) n8++;
          if (tp !== T.CLIFF && (n8 >= 5 || ortho >= 3)) {
            this.setTile(x, y, T.CLIFF);
          } else if (tp === T.CLIFF && ortho <= 1) {
            this.setTile(x, y, T.GRASS);
          }
        }
      }
    }

    // Re-punch explicit wide canyon passes so smoothing never narrows them
    for (let pi = 0; pi < passZones.length; pi++) {
      const pz = passZones[pi];
      for (let y = Math.max(1, pz.y - pz.halfH); y <= Math.min(H - 2, pz.y + pz.halfH); y++) {
        for (let x = Math.max(1, pz.cx - pz.halfW); x <= Math.min(W - 2, pz.cx + pz.halfW); x++) {
          const tp = this.grid[y][x].type;
          if (tp === T.CLIFF || tp === T.WATER) {
            this.setTile(x, y, T.GRASS);
          }
        }
      }
    }

    // Cleanup lone single-tile cliff spurs BEFORE final pocket sealing so no 1-tile gap opens afterward
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (this.grid[y][x].type !== T.CLIFF) continue;
        let ortho = 0;
        if (this.grid[y - 1][x].type === T.CLIFF) ortho++;
        if (this.grid[y + 1][x].type === T.CLIFF) ortho++;
        if (this.grid[y][x - 1].type === T.CLIFF) ortho++;
        if (this.grid[y][x + 1].type === T.CLIFF) ortho++;
        if (ortho === 0) this.setTile(x, y, T.GRASS);
      }
    }

    // Seal hollow walkable pockets inside massifs & ensure zero isolated dry land pockets
    for (let iter = 0; iter < 8; iter++) {
      this._landCompDirty = true;
      this.recalculateLandConnectivity();
      const comp = this.landCompGrid;
      const prim = this._primaryLandComp;
      const sizes = new Int32Array(256);
      for (let i = 0; i < comp.length; i++) {
        if (comp[i] > 0) sizes[comp[i]]++;
      }
      let changed = false;
      for (let cid = 1; cid < 256; cid++) {
        if (cid === prim || sizes[cid] === 0) continue;
        // Check if this disconnected pocket is small & bounded by T.CLIFF
        let touchesCliff = false;
        let touchesWater = false;
        for (let y = 0; y < H; y++) {
          const rOff = y * W;
          for (let x = 0; x < W; x++) {
            if (comp[rOff + x] !== cid) continue;
            if (x > 0 && this.grid[y][x - 1].type === T.CLIFF) touchesCliff = true;
            if (x + 1 < W && this.grid[y][x + 1].type === T.CLIFF) touchesCliff = true;
            if (y > 0 && this.grid[y - 1][x].type === T.CLIFF) touchesCliff = true;
            if (y + 1 < H && this.grid[y + 1][x].type === T.CLIFF) touchesCliff = true;
            if (x > 0 && this.grid[y][x - 1].type === T.WATER) touchesWater = true;
            if (x + 1 < W && this.grid[y][x + 1].type === T.WATER) touchesWater = true;
            if (y > 0 && this.grid[y - 1][x].type === T.WATER) touchesWater = true;
            if (y + 1 < H && this.grid[y + 1][x].type === T.WATER) touchesWater = true;
          }
        }
        if (sizes[cid] < 40 && touchesCliff) {
          // Fill hollow pocket solid with T.CLIFF
          for (let y = 0; y < H; y++) {
            const rOff = y * W;
            for (let x = 0; x < W; x++) {
              if (comp[rOff + x] === cid) this.setTile(x, y, T.CLIFF);
            }
          }
          changed = true;
        } else if (sizes[cid] < 12 && touchesWater && !touchesCliff) {
          // Tiny stranded 1-tile sand/grass speck inside a pond/river -> submerge cleanly
          for (let y = 0; y < H; y++) {
            const rOff = y * W;
            for (let x = 0; x < W; x++) {
              if (comp[rOff + x] === cid) this.setTile(x, y, T.WATER);
            }
          }
          changed = true;
        } else if (sizes[cid] >= 40 && touchesCliff && !touchesWater) {
          // Large severed highland sector: carve a clean 6-tile canyon pass to primary landmass
          let bx = -1, by = -1, bdx = 1, bdy = 0, bestLen = 999;
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (let y = 3; y < H - 3; y += 2) {
            for (let x = 3; x < W - 3; x += 2) {
              if (comp[y * W + x] !== cid) continue;
              for (let d = 0; d < 4; d++) {
                const dx = dirs[d][0], dy = dirs[d][1];
                let sx2 = x + dx, sy2 = y + dy, len = 0;
                while (len < 16 && this.inBounds(sx2, sy2) && this.grid[sy2][sx2].type === T.CLIFF) {
                  len++; sx2 += dx; sy2 += dy;
                }
                if (len >= 1 && len < bestLen && this.inBounds(sx2, sy2) && comp[sy2 * W + sx2] === prim) {
                  bestLen = len; bx = x; by = y; bdx = dx; bdy = dy;
                }
              }
            }
          }
          if (bx >= 0) {
            for (let k = 0; k <= bestLen + 1; k++) {
              const cx2 = bx + bdx * k;
              const cy2 = by + bdy * k;
              for (let w = -2; w <= 2; w++) {
                const px = cx2 + (bdx === 0 ? w : 0);
                const py = cy2 + (bdy === 0 ? w : 0);
                if (this.inBounds(px, py) && this.grid[py][px].type === T.CLIFF) {
                  this.setTile(px, py, T.GRASS);
                }
              }
            }
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    this._landCompDirty = true;
    this.recalculateLandConnectivity();
  }

  ensureAllLandSectorsConnected() {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    for (let iter = 0; iter < 8; iter++) {
      this._landCompDirty = true;
      this.recalculateLandConnectivity();
      const comp = this.landCompGrid;
      const prim = this._primaryLandComp;
      const sizes = new Int32Array(256);
      for (let i = 0; i < comp.length; i++) {
        if (comp[i] > 0) sizes[comp[i]]++;
      }
      let targetComp = 0;
      let targetSize = 0;
      for (let cid = 1; cid < 256; cid++) {
        if (cid === prim) continue;
        if (sizes[cid] >= 20 && sizes[cid] > targetSize) {
          targetSize = sizes[cid];
          targetComp = cid;
        }
      }
      if (targetComp === 0) break;

      let bestFord = null;
      let bestScore = -99999;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (let y = 2; y < H - 2; y += 2) {
        const rOff = y * W;
        for (let x = 2; x < W - 2; x += 2) {
          if (comp[rOff + x] !== targetComp) continue;
          for (let d = 0; d < 4; d++) {
            const dx = dirs[d][0];
            const dy = dirs[d][1];
            let sx = x + dx;
            let sy = y + dy;
            if (!this.inBounds(sx, sy) || this.grid[sy][sx].type !== T.WATER) continue;
            let len = 0;
            let reached = false;
            while (len < 7 && this.inBounds(sx, sy)) {
              if (this.grid[sy][sx].type === T.WATER) {
                len++;
                sx += dx;
                sy += dy;
              } else {
                if (comp[sy * W + sx] === prim) reached = true;
                break;
              }
            }
            if (!reached || len < 1 || len > 7) continue;
            const midX = x + dx * (len * 0.5);
            const midY = y + dy * (len * 0.5);
            const centerPen = Math.hypot(midX - W * 0.5, midY - H * 0.5) * 0.35;
            const edgePen = (midX < 8 || midX > W - 9 || midY < 8 || midY > H - 9) ? 18 : 0;
            const sc = 100 - len * 12 - centerPen - edgePen;
            if (sc > bestScore) {
              bestScore = sc;
              bestFord = { x, y, dx, dy, len, fx: sx, fy: sy };
            }
          }
        }
      }
      if (!bestFord) {
        // Fallback: bridge nearest pair of tiles across narrow water gap up to 14 tiles
        for (let y = 3; y < H - 3 && !bestFord; y += 3) {
          for (let x = 3; x < W - 3 && !bestFord; x += 3) {
            if (comp[y * W + x] !== targetComp) continue;
            for (let d = 0; d < 4; d++) {
              const dx = dirs[d][0], dy = dirs[d][1];
              let sx = x + dx, sy = y + dy, len = 0;
              while (len < 14 && this.inBounds(sx, sy) && this.grid[sy][sx].type === T.WATER) {
                len++; sx += dx; sy += dy;
              }
              if (len >= 1 && len <= 14 && this.inBounds(sx, sy) && comp[sy * W + sx] === prim) {
                bestFord = { x, y, dx, dy, len, fx: sx, fy: sy };
                break;
              }
            }
          }
        }
      }
      if (!bestFord) break;
      for (let k = 1; k <= bestFord.len; k++) {
        const bx = bestFord.x + bestFord.dx * k;
        const by = bestFord.y + bestFord.dy * k;
        if (this.inBounds(bx, by)) this.setTile(bx, by, T.STONE_BRIDGE);
      }
      if (this.isHardNaturalObstacle(this.grid[bestFord.y][bestFord.x].type)) this.setTile(bestFord.x, bestFord.y, T.GRASS);
      if (this.isHardNaturalObstacle(this.grid[bestFord.fy][bestFord.fx].type)) this.setTile(bestFord.fy, bestFord.fx, T.GRASS);
    }
    this._landCompDirty = true;
    this.recalculateLandConnectivity();
  }

  findFoundingCampAnchor() {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    if (this._landCompDirty) this.recalculateLandConnectivity();
    const prim = this._primaryLandComp;
    const comp = this.landCompGrid;

    let bestX = W >> 1;
    let bestY = H >> 1;
    let bestScore = -99999;

    const fCfg = Sim.CONFIG && Sim.CONFIG.FRONTIER;
    const minCy = fCfg ? (fCfg.PAD_Y + 10) : 10;
    const maxCy = fCfg ? (fCfg.PAD_Y + fCfg.STARTER_H - 11) : (H - 11);
    const minCx = fCfg ? (fCfg.PAD_X + 12) : 12;
    const maxCx = fCfg ? (fCfg.PAD_X + fCfg.STARTER_W - 13) : (W - 13);
    for (let pass = 0; pass < 2 && bestScore < -90000; pass++) {
      const maxWater = pass === 0 ? 0 : 4;
      const maxHard = pass === 0 ? 2 : 12;
      for (let cy = minCy; cy <= maxCy; cy += 2) {
        for (let cx = minCx; cx <= maxCx; cx += 2) {
          if (comp[cy * W + cx] !== prim || this.grid[cy][cx].type === T.WATER) continue;
          let waterCnt = 0;
          let hardCnt = 0;
          let grassCnt = 0;
          let abort = false;
          for (let dy = -5; dy <= 4 && !abort; dy++) {
            const ry = cy + dy;
            for (let dx = -7; dx <= 6; dx++) {
              const rx = cx + dx;
              const tp = this.grid[ry][rx].type;
              if (tp === T.WATER || tp === T.CLIFF) {
                waterCnt++;
                if (waterCnt > maxWater) { abort = true; break; }
              } else if (this.isHardNaturalObstacle(tp)) {
                hardCnt++;
                if (hardCnt > maxHard) { abort = true; break; }
              } else if (tp === T.GRASS || tp === T.DIRT) {
                grassCnt++;
              }
            }
          }
          if (abort) continue;
          // Compute approximate distance to water
          let nearWaterBonus = 0;
          if (this.isNearWater(cx, cy, 12)) {
            nearWaterBonus = this.isNearWater(cx, cy, 6) ? 10 : 18;
          }
          const dCenter = Math.hypot(cx - W * 0.5, cy - H * 0.5);
          const sc = grassCnt * 0.35 + nearWaterBonus - hardCnt * 8 - waterCnt * 6 - dCenter * 0.55;
          if (sc > bestScore) {
            bestScore = sc;
            bestX = cx;
            bestY = cy;
          }
        }
      }
    }
    if (bestScore < -90000) {
      // Ultimate safe dry tile fallback on primary component
      for (let y = 4; y < H - 4; y++) {
        for (let x = 4; x < W - 4; x++) {
          if (comp[y * W + x] === prim && this.grid[y][x].type !== T.WATER && !this.isHardNaturalObstacle(this.grid[y][x].type)) {
            return { x, y };
          }
        }
      }
    }
    return { x: bestX, y: bestY };
  }

  populateBiomeFloraAndMinerals(chosenArch, ridgePoints) {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    const ax = this.spawnAnchorX;
    const ay = this.spawnAnchorY;
    const areaScale = this.areaScale || ((W * H) / (64 * 42));
    const inCampClear = (x, y, rx = 6, ry = 5) => Math.abs(x - ax) <= rx && Math.abs(y - ay) <= ry;

    // 1. Natural timber groves with open meadow clearings
    const groveCount = Math.round(16 * areaScale);
    for (let g = 0; g < groveCount; g++) {
      let cx = 4 + Math.floor(Math.random() * (W - 8));
      let cy = 4 + Math.floor(Math.random() * (H - 8));
      for (let t = 0; t < 8; t++) {
        const tx = 4 + Math.floor(Math.random() * (W - 8));
        const ty = 4 + Math.floor(Math.random() * (H - 8));
        if (this.grid[ty][tx].type !== T.WATER && !inCampClear(tx, ty, 9, 7)) {
          cx = tx; cy = ty; break;
        }
      }
      const rad = 4 + Math.floor(Math.random() * 4);
      const count = 14 + Math.floor(Math.random() * 10);
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * rad;
        const tx = Math.round(cx + Math.cos(ang) * dist);
        const ty = Math.round(cy + Math.sin(ang) * dist);
        if (!this.inBounds(tx, ty) || inCampClear(tx, ty, 6, 5)) continue;
        if (this.grid[ty][tx].type === T.GRASS) {
          this.setTile(tx, ty, T.TREE);
        }
      }
    }

    // 2. Rock & Tier-2 mineral clusters biased to outer bluffs (or crag ridge spine)
    const starterScale = Math.min(3.0, areaScale);
    const placeRockCluster = (tileDef, count, rad, useRidge) => {
      for (let c = 0; c < count; c++) {
        let cx = 4 + Math.floor(Math.random() * (W - 8));
        let cy = 4 + Math.floor(Math.random() * (H - 8));
        if (useRidge && ridgePoints && ridgePoints.length > 0) {
          const rp = ridgePoints[Math.floor(Math.random() * ridgePoints.length)];
          cx = rp[0];
          cy = rp[1];
        } else {
          for (let t = 0; t < 12; t++) {
            const tx = 4 + Math.floor(Math.random() * (W - 8));
            const ty = 4 + Math.floor(Math.random() * (H - 8));
            const isOuter = (Math.abs(ty - H * 0.5) >= H * 0.24 || tx < W * 0.22 || tx > W * 0.78);
            if (isOuter && this.grid[ty][tx].type !== T.WATER && !inCampClear(tx, ty, 10, 8)) {
              cx = tx; cy = ty; break;
            }
          }
        }
        for (let i = 0; i < rad; i++) {
          const tx = cx + Math.floor((Math.random() - 0.5) * 4);
          const ty = cy + Math.floor((Math.random() - 0.5) * 4);
          if (!this.inBounds(tx, ty) || inCampClear(tx, ty, 7, 5)) continue;
          const tp = this.grid[ty][tx].type;
          if (tp === T.GRASS || tp === T.DIRT || (useRidge && tp === T.TREE)) {
            this.setTile(tx, ty, tileDef);
          }
        }
      }
    };
    const isCrag = chosenArch === 'crag_pass';
    // On crag_pass, cluster balanced talus boulders & ore/granite veins in cliff-base aprons (avoiding canyon flooding!)
    placeRockCluster(T.STONE_NODE, Math.round((isCrag ? 7 : 8) * starterScale), isCrag ? 5 : 6, isCrag);
    placeRockCluster(T.IRON_ORE, Math.max(4, Math.round((isCrag ? 5 : 4) * starterScale)), isCrag ? 3 : 4, isCrag);
    placeRockCluster(T.GRANITE_NODE, Math.max(4, Math.round((isCrag ? 4 : 4) * starterScale)), isCrag ? 3 : 4, isCrag);
    placeRockCluster(T.IRONWOOD_TREE, Math.max(5, Math.round(5 * starterScale)), 5, false);

    // 3. Cohesive 3–6 tile berry thickets along fertile water margins & grove edges (clear of village core)
    const berryThickets = Math.round(16 * starterScale);
    const thicketCenters = [];
    const thicketXs = new Int16Array(6);
    const thicketYs = new Int16Array(6);
    const dir4x = [1, -1, 0, 0];
    const dir4y = [0, 0, 1, -1];
    const dir8x = [1, -1, 0, 0, 1, 1, -1, -1];
    const dir8y = [0, 0, 1, -1, 1, -1, 1, -1];
    for (let c = 0; c < berryThickets; c++) {
      let cx = -1, cy = -1;
      for (let t = 0; t < 36; t++) {
        const tx = 3 + Math.floor(Math.random() * (W - 6));
        const ty = 3 + Math.floor(Math.random() * (H - 6));
        if (this.grid[ty][tx].type !== T.GRASS || inCampClear(tx, ty, 10, 10)) continue;
        if (this.isClearOfVillageForBush && !this.isClearOfVillageForBush(tx, ty, 10)) continue;
        const nearEco = this.isNearTreeOrWaterForBush ? this.isNearTreeOrWaterForBush(tx, ty) : this.isNearWater(tx, ty, 4);
        if (!nearEco) continue;
        let tooClose = false;
        for (let ti = 0; ti < thicketCenters.length; ti += 2) {
          if (Math.abs(tx - thicketCenters[ti]) <= 5 && Math.abs(ty - thicketCenters[ti + 1]) <= 5) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        cx = tx;
        cy = ty;
        break;
      }
      if (cx < 0) continue;
      thicketCenters.push(cx, cy);
      const targetSize = 3 + Math.floor(Math.random() * 4); // 3–6 contiguous tiles
      this.setTile(cx, cy, T.BERRY_BUSH);
      thicketXs[0] = cx;
      thicketYs[0] = cy;
      let count = 1;
      for (let attempt = 0; attempt < 28 && count < targetSize; attempt++) {
        const base = Math.floor(Math.random() * count);
        const bx = thicketXs[base];
        const by = thicketYs[base];
        const useDiag = attempt >= 16;
        const dirs = useDiag ? 8 : 4;
        const dStart = Math.floor(Math.random() * dirs);
        for (let d = 0; d < dirs; d++) {
          const di = (dStart + d) % dirs;
          const nx = bx + (useDiag ? dir8x[di] : dir4x[di]);
          const ny = by + (useDiag ? dir8y[di] : dir4y[di]);
          if (!this.inBounds(nx, ny) || inCampClear(nx, ny, 9, 9)) continue;
          if (this.isClearOfVillageForBush && !this.isClearOfVillageForBush(nx, ny, 9)) continue;
          if (this.grid[ny][nx].type !== T.GRASS) continue;
          this.setTile(nx, ny, T.BERRY_BUSH);
          thicketXs[count] = nx;
          thicketYs[count] = ny;
          count++;
          break;
        }
      }
    }

    // 4. Medicinal herb patches along shorelines & forest margins
    this.scatterHerbPatches(Math.max(9, Math.round(9 * starterScale)));
    this.seedFrontierResources();
    if (this.rebuildUnlockedTileGrid) this.rebuildUnlockedTileGrid();
  }

  seedFrontierResources() {
    const T = Sim.CONFIG.TILES;
    const fCfg = Sim.CONFIG && Sim.CONFIG.FRONTIER;
    if (!fCfg || !Array.isArray(fCfg.CHUNKS)) return;
    const margin = 2;
    for (let ci = 0; ci < fCfg.CHUNKS.length; ci++) {
      const ch = fCfg.CHUNKS[ci];
      if (!ch || ch.kind === 'starter') continue;
      const xMin = Math.max(1, ch.x0 + margin);
      const xMax = Math.min(this.w - 2, ch.x0 + ch.w - 1 - margin);
      const yMin = Math.max(1, ch.y0 + margin);
      const yMax = Math.min(this.h - 2, ch.y0 + ch.h - 1 - margin);
      if (xMin >= xMax || yMin >= yMax) continue;
      const spanW = xMax - xMin + 1;
      const spanH = yMax - yMin + 1;
      const area = spanW * spanH;
      const hwClusters = (ch.biome === 'hardwood' || ch.biome === 'hardwood_granite')
        ? Math.max(5, Math.round(area / 320))
        : Math.max(2, Math.round(area / 620));
      const grClusters = (ch.biome === 'granite' || ch.biome === 'hardwood_granite')
        ? Math.max(4, Math.round(area / 360))
        : Math.max(2, Math.round(area / 700));
      for (let k = 0; k < hwClusters; k++) {
        const cx = xMin + Math.floor(Math.random() * spanW);
        const cy = yMin + Math.floor(Math.random() * spanH);
        for (let i = 0; i < 6; i++) {
          const tx = cx + Math.floor((Math.random() - 0.5) * 5);
          const ty = cy + Math.floor((Math.random() - 0.5) * 5);
          if (tx < xMin || tx > xMax || ty < yMin || ty > yMax) continue;
          const tp = this.grid[ty][tx].type;
          if (tp === T.GRASS || tp === T.DIRT || tp === T.TREE) {
            this.setTile(tx, ty, T.IRONWOOD_TREE);
          }
        }
      }
      for (let k = 0; k < grClusters; k++) {
        const cx = xMin + Math.floor(Math.random() * spanW);
        const cy = yMin + Math.floor(Math.random() * spanH);
        const oreRoll = Math.random() < 0.25 ? T.IRON_ORE : T.GRANITE_NODE;
        for (let i = 0; i < 5; i++) {
          const tx = cx + Math.floor((Math.random() - 0.5) * 4);
          const ty = cy + Math.floor((Math.random() - 0.5) * 4);
          if (tx < xMin || tx > xMax || ty < yMin || ty > yMax) continue;
          const tp = this.grid[ty][tx].type;
          if (tp === T.GRASS || tp === T.DIRT || tp === T.TREE) {
            this.setTile(tx, ty, oreRoll);
          }
        }
      }
    }
  }

  // v2.9.6c: Deterministic starting-quadrant resource safety net strictly within initial unlocked bounds
  ensureStartingQuadrantResources() {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    if (!this.grid || !this.grid.length) return { stoneAdded: 0, treeAdded: 0, berryAdded: 0 };

    const ub = this.unlockedBounds || { minX: 0, minY: 0, maxX: W, maxY: H };
    const x0B = Math.max(0, ub.minX | 0);
    const y0B = Math.max(0, ub.minY | 0);
    const x1B = Math.min(W, ub.maxX | 0);
    const y1B = Math.min(H, ub.maxY | 0);
    const xMin = Math.max(2, x0B + 2);
    const xMax = Math.min(W - 3, x1B - 3);
    const yMin = Math.max(2, y0B + 2);
    const yMax = Math.min(H - 3, y1B - 3);
    if (xMin >= xMax || yMin >= yMax) return { stoneAdded: 0, treeAdded: 0, berryAdded: 0 };

    const ax = this.spawnAnchorX;
    const ay = this.spawnAnchorY;
    const ug = this.unlockedTileGrid;
    const comp = this.landCompGrid;
    const spawnComp = (comp && this.inBounds(ax, ay) && comp[ay * W + ax] > 0)
      ? comp[ay * W + ax]
      : (this._primaryLandComp || 1);

    const isUnlocked = (x, y) => {
      if (!this.inBounds(x, y)) return false;
      const idx = y * W + x;
      if (ug && ug[idx] === 0) return false;
      const t = this.grid[y][x];
      return Boolean(t && !t.frontierLocked);
    };
    const isWalkableFloor = (tp) => (
      tp === T.GRASS || tp === T.DIRT || tp === T.BERRY_BUSH || tp === T.HERB_PATCH
    );
    const isBridge = (tp) => (
      tp === T.STONE_BRIDGE || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE_H || tp === T.WOOD_BRIDGE_H
    );

    const isTileAccessibleOnSpawnComp = (x, y, allowSelfWalkable) => {
      if (!isUnlocked(x, y)) return false;
      const idx = y * W + x;
      if (allowSelfWalkable && (!comp || comp[idx] === spawnComp)) return true;
      for (let d = 0; d < 4; d++) {
        const nx = d === 0 ? x + 1 : (d === 1 ? x - 1 : x);
        const ny = d === 2 ? y + 1 : (d === 3 ? y - 1 : y);
        if (!isUnlocked(nx, ny)) continue;
        const nIdx = ny * W + nx;
        const nt = this.grid[ny][nx];
        if (nt && isWalkableFloor(nt.type) && (!comp || comp[nIdx] === spawnComp)) return true;
      }
      return false;
    };

    let stoneCount = 0;
    let treeCount = 0;
    let berryCount = 0;
    for (let y = y0B; y < y1B; y++) {
      const row = this.grid[y];
      if (!row) continue;
      for (let x = x0B; x < x1B; x++) {
        const t = row[x];
        if (!t || t.frontierLocked) continue;
        const tp = t.type;
        if (tp === T.STONE_NODE) {
          if (isTileAccessibleOnSpawnComp(x, y, false)) stoneCount++;
        } else if (tp === T.TREE) {
          if (isTileAccessibleOnSpawnComp(x, y, false)) treeCount++;
        } else if (tp === T.BERRY_BUSH) {
          if (isTileAccessibleOnSpawnComp(x, y, true)) berryCount++;
        }
      }
    }

    const canStampResourceAt = (x, y, campRx, campRy, nonWalkable) => {
      if (x < xMin || x > xMax || y < yMin || y > yMax) return false;
      if (Math.abs(x - ax) <= campRx && Math.abs(y - ay) <= campRy) return false;
      if (!isUnlocked(x, y)) return false;
      const idx = y * W + x;
      if (comp && comp[idx] !== spawnComp) return false;
      const t = this.grid[y][x];
      if (!t || (t.type !== T.GRASS && t.type !== T.DIRT)) return false;

      let walkAdj = 0;
      let nonWalkE = false, nonWalkW = false, nonWalkN = false, nonWalkS = false;
      for (let d = 0; d < 4; d++) {
        const nx = d === 0 ? x + 1 : (d === 1 ? x - 1 : x);
        const ny = d === 2 ? y + 1 : (d === 3 ? y - 1 : y);
        if (!this.inBounds(nx, ny)) {
          if (d === 0) nonWalkE = true;
          else if (d === 1) nonWalkW = true;
          else if (d === 2) nonWalkS = true;
          else nonWalkN = true;
          continue;
        }
        const nt = this.grid[ny][nx];
        if (!nt) continue;
        if (isBridge(nt.type)) return false;
        const nIdx = ny * W + nx;
        const okWalk = !nt.frontierLocked && (!ug || ug[nIdx] === 1) && isWalkableFloor(nt.type) && (!comp || comp[nIdx] === spawnComp);
        if (okWalk) walkAdj++;
        if (nonWalkable && (!nt.type || !nt.type.walkable || nt.type === T.WATER || nt.type === T.CLIFF)) {
          if (d === 0) nonWalkE = true;
          else if (d === 1) nonWalkW = true;
          else if (d === 2) nonWalkS = true;
          else nonWalkN = true;
        }
      }
      if (walkAdj < (nonWalkable ? 2 : 1)) return false;
      if (nonWalkable && ((nonWalkE && nonWalkW) || (nonWalkN && nonWalkS))) return false;
      return true;
    };

    const stampClusters = (tileDef, needed, clusterMin, clusterMax, rad, campRx, campRy, nonWalkable, preferOuter) => {
      if (needed <= 0) return 0;
      let placed = 0;
      const spanW = xMax - xMin + 1;
      const spanH = yMax - yMin + 1;
      const maxAttempts = Math.max(24, needed * 8);
      for (let a = 0; a < maxAttempts && placed < needed; a++) {
        const cx = xMin + Math.floor(Math.random() * spanW);
        const cy = yMin + Math.floor(Math.random() * spanH);
        if (preferOuter && a < (maxAttempts >> 1) && Math.hypot(cx - ax, cy - ay) < 10) continue;
        if (!canStampResourceAt(cx, cy, campRx, campRy, nonWalkable)) continue;
        const targetSize = Math.min(needed - placed, clusterMin + Math.floor(Math.random() * (clusterMax - clusterMin + 1)));
        let clusterPlaced = 0;
        const tries = targetSize * 6;
        for (let i = 0; i < tries && clusterPlaced < targetSize && placed < needed; i++) {
          const tx = i === 0 ? cx : (cx + Math.floor((Math.random() - 0.5) * (rad * 2 + 1)));
          const ty = i === 0 ? cy : (cy + Math.floor((Math.random() - 0.5) * (rad * 2 + 1)));
          if (!canStampResourceAt(tx, ty, campRx, campRy, nonWalkable)) continue;
          this.setTile(tx, ty, tileDef);
          clusterPlaced++;
          placed++;
        }
      }
      // Deterministic scan fallback for cramped maps (e.g., crag_pass / river_isle)
      for (let pass = 0; pass < 2 && placed < needed; pass++) {
        const rx = pass === 0 ? campRx : Math.min(campRx, 4);
        const ry = pass === 0 ? campRy : Math.min(campRy, 4);
        for (let y = yMin; y <= yMax && placed < needed; y++) {
          for (let x = xMin; x <= xMax && placed < needed; x++) {
            if (!canStampResourceAt(x, y, rx, ry, pass === 0 ? nonWalkable : false)) continue;
            this.setTile(x, y, tileDef);
            placed++;
          }
        }
      }
      return placed;
    };

    const MIN_STONE = 16;
    const MIN_TREES = 45;
    const MIN_BERRIES = 14;
    const stoneAdded = stoneCount < MIN_STONE
      ? stampClusters(T.STONE_NODE, MIN_STONE - stoneCount, 5, 7, 2, 7, 5, true, true)
      : 0;
    const treeAdded = treeCount < MIN_TREES
      ? stampClusters(T.TREE, MIN_TREES - treeCount, 8, 12, 3, 6, 5, true, false)
      : 0;
    const stampBerryThickets = (needed) => {
      if (needed <= 0) return 0;
      let placed = 0;
      const spanW = xMax - xMin + 1;
      const spanH = yMax - yMin + 1;
      const txBuf = new Int16Array(6);
      const tyBuf = new Int16Array(6);
      const d4x = [1, -1, 0, 0];
      const d4y = [0, 0, 1, -1];
      for (let pass = 0; pass < 2 && placed < needed; pass++) {
        const cr = pass === 0 ? 8 : 5;
        const requireEco = pass === 0;
        for (let a = 0; a < 48 && placed < needed; a++) {
          const cx = xMin + Math.floor(Math.random() * spanW);
          const cy = yMin + Math.floor(Math.random() * spanH);
          if (!canStampResourceAt(cx, cy, cr, cr, false)) continue;
          if (requireEco && this.isNearTreeOrWaterForBush && !this.isNearTreeOrWaterForBush(cx, cy)) continue;
          const tSize = Math.min(needed - placed, 3 + Math.floor(Math.random() * 4));
          this.setTile(cx, cy, T.BERRY_BUSH);
          txBuf[0] = cx;
          tyBuf[0] = cy;
          let count = 1;
          placed++;
          for (let tries = 0; tries < 24 && count < tSize && placed < needed; tries++) {
            const bi = Math.floor(Math.random() * count);
            const bx = txBuf[bi], by = tyBuf[bi];
            const ds = Math.floor(Math.random() * 4);
            for (let d = 0; d < 4; d++) {
              const di = (ds + d) & 3;
              const nx = bx + d4x[di], ny = by + d4y[di];
              if (!canStampResourceAt(nx, ny, cr, cr, false)) continue;
              this.setTile(nx, ny, T.BERRY_BUSH);
              txBuf[count] = nx;
              tyBuf[count] = ny;
              count++;
              placed++;
              break;
            }
          }
        }
      }
      if (placed < needed) {
        placed += stampClusters(T.BERRY_BUSH, needed - placed, 3, 6, 1, 5, 5, false, false);
      }
      return placed;
    };
    const berryAdded = berryCount < MIN_BERRIES
      ? stampBerryThickets(MIN_BERRIES - berryCount)
      : 0;

    if (stoneAdded > 0 || treeAdded > 0 || berryAdded > 0) {
      this._landCompDirty = true;
      this.recalculateLandConnectivity();
      this.terrainDirty = true;
    }
    return { stoneAdded, treeAdded, berryAdded };
  }

  pickFoundingSpawnTiles(count) {
    const T = Sim.CONFIG.TILES;
    const W = this.w;
    const H = this.h;
    if (this._landCompDirty) this.recalculateLandConnectivity();
    const prim = this._primaryLandComp;
    const comp = this.landCompGrid;
    const ax = this.spawnAnchorX;
    const ay = this.spawnAnchorY;
    const out = [];
    const seen = new Uint8Array(W * H);

    const isGoodSpawn = (x, y) => {
      if (!this.inBounds(x, y)) return false;
      const idx = y * W + x;
      if (seen[idx]) return false;
      if (comp[idx] !== prim) return false;
      const t = this.grid[y][x];
      return Boolean(t && t.type && t.type.walkable && t.type !== T.WATER && !this.isHardNaturalObstacle(t.type));
    };

    for (let rad = 0; rad <= 16 && out.length < count; rad++) {
      for (let dy = -rad; dy <= rad && out.length < count; dy++) {
        for (let dx = -rad; dx <= rad && out.length < count; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const x = ax + dx;
          const y = ay + dy;
          if (isGoodSpawn(x, y)) {
            seen[y * W + x] = 1;
            out.push({ x, y });
          }
        }
      }
    }
    // Safety sweep if tight camp area
    for (let y = 2; y < H - 2 && out.length < count; y++) {
      for (let x = 2; x < W - 2 && out.length < count; x++) {
        if (isGoodSpawn(x, y)) {
          seen[y * W + x] = 1;
          out.push({ x, y });
        }
      }
    }
    return out;
  }

  createTile(tileDef) {
    const T = Sim.CONFIG.TILES;
    const safeDef = tileDef || T.GRASS;
    let baseMoisture = 0.32;
    if (safeDef === T.WATER) baseMoisture = 1.0;
    else if (safeDef === T.WOOD_BRIDGE || safeDef === T.STONE_BRIDGE) baseMoisture = 0.56 + (Math.random() - 0.5) * 0.06;
    else if (safeDef === T.TREE) baseMoisture = 0.48;
    else if (safeDef === T.STONE_GRANARY) baseMoisture = 0.14;

    const tile = {
      type: safeDef,
      temp: 18,
      moisture: baseMoisture,
      fuel: safeDef.fuel || 0,
      integrity: safeDef.maxIntegrity || 100,
      onFire: false,
      blazeId: 0,
      lastBlazeId: 0,
      lastBlazeTick: -99,
      berries: safeDef === T.BERRY_BUSH ? 3 : 0,
      regrowTimer: 0,
      isIndoors: false,
      roomId: 0,
      doorRoomId: 0,
      doorRoomIdB: 0,
      bedOwnerId: 0,
      builderId: 0,
      builderName: '',
      lampLit: Boolean(safeDef.isLamp) && (this.hour >= 18.0 || this.hour < 6.0),
      lampOutReason: '',
      lampEstateId: 0,
      isCivicLamp: false,
      lampSnuffedUntil: 0,
      lampSnuffedById: 0,
      lampSnuffedTick: -999,
      porchBuilderId: 0,
      porchBuilderName: '',
      traffic: 0,
      isRoadDirt: false,
      orphanedTicks: 0,
      hadTreeStump: false,
      crimeScene: null,
      memorialFor: '',
      memorial: null,
      burialKind: '',
      isConsecrated: false,
      frontierLocked: false,
      homesteadEstateId: 0,
      _blockedExpansion: false,
      cropStage: 0,
      cropEstateId: 0,
      lastGrazedTick: -9999,
      lastGrazedByAnimalId: 0,
      lastGrazedKind: '',
      lastGrazedComplainedTick: -9999,
      cultivatorId: 0,
      cultivatorName: '',
      plotId: 0,
      plotMinX: 0,
      plotMinY: 0,
      plotMaxX: 0,
      plotMaxY: 0,
      untendedTicks: 0,
      ledgerDiscipline: '',
      ledgerAuthorName: '',
      ledgerEstateId: 0,
      charges: safeDef === T.HERB_PATCH ? (T.HERB_PATCH.maxCharges || 3) : 0,
      alchemyOwnerId: 0,
      alchemyOwnerName: '',
      alchemyEstateId: 0,
      societyId: 0,
      storage: null,
      armory: null,
      forgeStock: null,
      apothecary: null,
      alembicStock: null,
      alchemyStats: null,
      fishTrap: safeDef.isFishTrap ? { rawFish: 0, cap: 2, progress: 0, ownerId: 0, ownerName: '' } : null,
      pierCatches: 0,
      _fireMinUntilTick: 0,
      builtDay: 0
    };

    if (safeDef.isStorage) {
      tile.storage = {
        berries: 0,
        rations: 0, // Preserved dried berries!
        wood: 0,
        stone: 0,
        grain: 0,
        smokedMeat: 0,
        curedLeather: 0,
        rawMeat: 0,
        rawHide: 0,
        rawFish: 0,
        smokedFish: 0,
        ore: 0,
        ingot: 0,
        hardwood: 0,
        ashlar: 0,
        herbs: 0,
        poultice: 0,
        frostTonic: 0,
        calmingDraught: 0,
        nightshade: 0,
        poisonVial: 0,
        estateId: 0,
        isEstateLarder: false,
        spoilProgress: 0,
        dryProgress: 0,
        meatSmokeProgress: 0,
        hideTanProgress: 0,
        fishSmokeProgress: 0,
        smokemasterUntil: 0,
        ownerId: 0,
        campX: -1,
        campY: -1
      };
    }
    if (safeDef.isArmoryRack) {
      tile.armory = {
        ironAxes: 0,
        ironBlades: 0,
        leatherJerkins: 0,
        ironMails: 0,
        sabBlades: 0,
        sabMails: 0,
        ownerId: 0,
        estateId: 0
      };
    }
    if (safeDef.isBloomery || safeDef.isAnvil) {
      tile.forgeStock = { ore: 0, wood: 0, ingot: 0, curedLeather: 0 };
    }
    if (safeDef.isApothecaryShelf) {
      tile.apothecary = {
        herbs: 0,
        poultice: 0,
        frostTonic: 0,
        calmingDraught: 0,
        quenchFlask: 0,
        nightshade: 0,
        poisonVial: 0,
        ownerId: 0,
        estateId: 0
      };
    }
    if (safeDef.isAlembic) {
      tile.alembicStock = { herbs: 0, berries: 0, grain: 0, nightshade: 0, distillingKind: '', progress: 0 };
    }
    if (safeDef.isAlchemyLedger) {
      tile.alchemyStats = {
        poulticesDistilled: 0,
        tonicsDistilled: 0,
        draughtsDistilled: 0,
        livesMended: 0,
        psychesStabilized: 0,
        toxinsBrewed: 0,
        poisonsSold: 0,
        unaccountedNightshade: 0,
        missingTinctures: 0,
        auditSuspectId: 0,
        auditedBySleuthId: 0,
        discoveredFormulas: []
      };
    }

    return tile;
  }

  awardCivicMarks(amount, reason = '', isCraftCap = false, popupPos = null) {
    const amt = Math.max(0, amount | 0);
    if (amt <= 0) return 0;
    let grant = amt;
    if (isCraftCap) {
      if (this._dailyCraftMarksDay !== this.day) {
        this._dailyCraftMarksDay = this.day;
        this._dailyCraftMarks = 0;
      }
      const rem = Math.max(0, 18 - (this._dailyCraftMarks || 0));
      if (rem <= 0) return 0;
      grant = Math.min(amt, rem);
      this._dailyCraftMarks = (this._dailyCraftMarks || 0) + grant;
    }
    this.civicMarks = (this.civicMarks || 0) + grant;
    if (this.stats) this.stats.civicMarksEarned = (this.stats.civicMarksEarned || 0) + grant;
    if (!this.civicMarksBreakdown) this.civicMarksBreakdown = { prosperity: 0, petitions: 0, milestones: 0 };
    if (reason === 'petition') this.civicMarksBreakdown.petitions = (this.civicMarksBreakdown.petitions || 0) + grant;
    else if (reason === 'milestone') this.civicMarksBreakdown.milestones = (this.civicMarksBreakdown.milestones || 0) + grant;
    else this.civicMarksBreakdown.prosperity = (this.civicMarksBreakdown.prosperity || 0) + grant;

    if (this.marksPopups && this.marksPopups.length > 0) {
      let px = this.spawnAnchorX !== undefined ? this.spawnAnchorX : (this.w >> 1);
      let py = this.spawnAnchorY !== undefined ? this.spawnAnchorY : (this.h >> 1);
      if (Array.isArray(popupPos) && popupPos.length >= 2 && Number.isFinite(popupPos[0]) && Number.isFinite(popupPos[1])) {
        px = popupPos[0];
        py = popupPos[1];
      } else if (this.mootHall && this.inBounds(this.mootHall.daisX, this.mootHall.daisY)) {
        px = this.mootHall.daisX;
        py = this.mootHall.daisY;
      }
      const slot = this.marksPopups[this._marksPopupHead % this.marksPopups.length];
      this._marksPopupHead = (this._marksPopupHead + 1) % this.marksPopups.length;
      slot.active = true;
      slot.x = px;
      slot.y = py;
      slot.amount = grant;
      slot.label = `+${grant} Marks`;
      slot.tick = this.tickCount | 0;
    }
    return grant;
  }

  getFunAuraAt(x, y) {
    if (!this.funAuraGrid || !this.inBounds(x, y)) return 0;
    return this.funAuraGrid[(y | 0) * this.w + (x | 0)] || 0;
  }

  markTerrainDirtyFull(soft = false) {
    this._terrainDirtyFull = true;
    if (soft) this.terrainDirtySoft = true;
    else this.terrainDirty = true;
    this._terrainDirtyMinX = 0;
    this._terrainDirtyMinY = 0;
    this._terrainDirtyMaxX = this.w - 1;
    this._terrainDirtyMaxY = this.h - 1;
    this._dirtyRectCount = 0;
  }

  markTerrainDirtyRect(x0, y0, x1, y1, soft = false, pad = 3) {
    if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) {
      this.markTerrainDirtyFull(soft);
      return;
    }
    const p = pad >= 0 ? (pad | 0) : 3;
    let minX = Math.max(0, (Math.min(x0, x1) | 0) - p);
    let minY = Math.max(0, (Math.min(y0, y1) | 0) - p);
    let maxX = Math.min(this.w - 1, (Math.max(x0, x1) | 0) + p);
    let maxY = Math.min(this.h - 1, (Math.max(y0, y1) | 0) + p);
    if (!this._terrainDirtyFull) {
      if (this._terrainDirtyMaxX < this._terrainDirtyMinX || this._terrainDirtyMaxY < this._terrainDirtyMinY) {
        this._terrainDirtyMinX = minX;
        this._terrainDirtyMinY = minY;
        this._terrainDirtyMaxX = maxX;
        this._terrainDirtyMaxY = maxY;
      } else {
        if (minX < this._terrainDirtyMinX) this._terrainDirtyMinX = minX;
        if (minY < this._terrainDirtyMinY) this._terrainDirtyMinY = minY;
        if (maxX > this._terrainDirtyMaxX) this._terrainDirtyMaxX = maxX;
        if (maxY > this._terrainDirtyMaxY) this._terrainDirtyMaxY = maxY;
      }
      const rx0Arr = this._dirtyRectX0;
      const ry0Arr = this._dirtyRectY0;
      const rx1Arr = this._dirtyRectX1;
      const ry1Arr = this._dirtyRectY1;
      if (rx0Arr && ry0Arr && rx1Arr && ry1Arr) {
        let count = this._dirtyRectCount | 0;
        let mergedIdx = -1;
        for (let i = 0; i < count; i++) {
          if (minX <= rx1Arr[i] + 6 && maxX >= rx0Arr[i] - 6 &&
              minY <= ry1Arr[i] + 6 && maxY >= ry0Arr[i] - 6) {
            if (minX < rx0Arr[i]) rx0Arr[i] = minX;
            if (minY < ry0Arr[i]) ry0Arr[i] = minY;
            if (maxX > rx1Arr[i]) rx1Arr[i] = maxX;
            if (maxY > ry1Arr[i]) ry1Arr[i] = maxY;
            minX = rx0Arr[i];
            minY = ry0Arr[i];
            maxX = rx1Arr[i];
            maxY = ry1Arr[i];
            mergedIdx = i;
            break;
          }
        }
        if (mergedIdx >= 0) {
          // Coalesce any subsequent rects that now overlap the expanded rect
          let w = 0;
          for (let i = 0; i < count; i++) {
            if (i === mergedIdx) {
              rx0Arr[w] = minX; ry0Arr[w] = minY; rx1Arr[w] = maxX; ry1Arr[w] = maxY;
              mergedIdx = w;
              w++;
              continue;
            }
            if (minX <= rx1Arr[i] + 6 && maxX >= rx0Arr[i] - 6 &&
                minY <= ry1Arr[i] + 6 && maxY >= ry0Arr[i] - 6) {
              if (rx0Arr[i] < minX) minX = rx0Arr[i];
              if (ry0Arr[i] < minY) minY = ry0Arr[i];
              if (rx1Arr[i] > maxX) maxX = rx1Arr[i];
              if (ry1Arr[i] > maxY) maxY = ry1Arr[i];
              rx0Arr[mergedIdx] = minX; ry0Arr[mergedIdx] = minY;
              rx1Arr[mergedIdx] = maxX; ry1Arr[mergedIdx] = maxY;
              continue;
            }
            if (w !== i) {
              rx0Arr[w] = rx0Arr[i]; ry0Arr[w] = ry0Arr[i]; rx1Arr[w] = rx1Arr[i]; ry1Arr[w] = ry1Arr[i];
            }
            w++;
          }
          this._dirtyRectCount = w;
        } else if (count < rx0Arr.length) {
          rx0Arr[count] = minX;
          ry0Arr[count] = minY;
          rx1Arr[count] = maxX;
          ry1Arr[count] = maxY;
          this._dirtyRectCount = count + 1;
        } else {
          this.markTerrainDirtyFull(soft);
          return;
        }
      }
    }
    if (soft) {
      this.terrainDirtySoft = true;
    } else {
      this.terrainDirty = true;
    }
  }

  setTile(x, y, tileDef, preserveStorage = null, builderNpc = null, softTerrainDirty = false) {
    if (!this.inBounds(x, y) || !tileDef) return;
    const T = Sim.CONFIG.TILES;
    const prev = (this.grid[y] && this.grid[y][x]) ? this.grid[y][x] : null;
    if (!prev || prev.type !== tileDef) {
      this._pathRev = (this._pathRev | 0) + 1;
    }
    const prevTemp = prev ? prev.temp : this.ambientTemp;
    const prevBarrier = prev ? (this.isEnclosureBarrier(prev.type) || prev.type === T.WATER) : false;
    const nextBarrier = this.isEnclosureBarrier(tileDef) || tileDef === T.WATER;
    const prevFurn = prev ? Boolean(prev.type.isBed || prev.type.isHearth || prev.type.isStorage || prev.type.isStoneFloor || prev.type.isMorgueSlab || prev.type.isLoftStairs) : false;
    const nextFurn = Boolean(tileDef.isBed || tileDef.isHearth || tileDef.isStorage || tileDef.isStoneFloor || tileDef.isMorgueSlab || tileDef.isLoftStairs);
    if ((prev && (prev.type.isFunProp || prev.type.isArenaFloor)) || tileDef.isFunProp || tileDef.isArenaFloor) {
      this.funAuraDirty = true;
    }
    const dCellIdx = y * this.w + x;
    if (this.seasonalDecorGrid && this.seasonalDecorGrid[dCellIdx] > 0 &&
        ((tileDef !== T.GRASS && tileDef !== T.DIRT && tileDef !== T.ASH) ||
         (prev && prev.onFire && tileDef === T.ASH))) {
      if (this.removeSeasonalDecorAt) this.removeSeasonalDecorAt(x, y);
    }
    if (tileDef !== T.GRASS && tileDef !== T.DIRT) {
      if (this.clearAutoClearPropsAt) {
        this.clearAutoClearPropsAt(x, y);
      } else if (this.ambientClutterGrid && this.ambientClutterGrid[dCellIdx] !== 0) {
        this.ambientClutterGrid[dCellIdx] = 0;
      }
    }

    const tile = this.createTile(tileDef);
    if (tileDef === T.FISHING_DOCK) tile.builtDay = this.day || 1;
    else if (tileDef === T.STONE_WALL || tileDef === T.ASHLAR_WALL) {
      if (prev && prev.builtDay > 0 && (prev.type === T.STONE_WALL || prev.type === T.ASHLAR_WALL)) {
        tile.builtDay = prev.builtDay;
      } else {
        tile.builtDay = this.day || 1;
      }
    }
    if (tileDef === T.CAMPFIRE) {
      tile.temp = 360;
      tile.fuel = Math.max(tile.fuel || 0, T.CAMPFIRE.fuel || 170);
      tile._fireMinUntilTick = this.tickCount + 90;
    }
    else if (tileDef === T.HEARTH) tile.temp = 240;
    else if (tileDef === T.BLOOMERY) tile.temp = 220;
    else tile.temp = prevTemp;

    if (builderNpc && typeof builderNpc === 'object') {
      tile.builderId = builderNpc.id || 0;
      tile.builderName = builderNpc.name || '';
    } else if (prev && prev.builderId > 0) {
      const keepBuilder = this.isWallTile(tileDef) || this.isAnyDoorTile(tileDef) ||
                          this.isSpecialistPropTile(tileDef) ||
                          tileDef === T.HEARTH || tileDef === T.BED || tileDef === T.CAMPFIRE ||
                          tileDef === T.STONE_BRIDGE || tileDef === T.WOOD_BRIDGE ||
                          Boolean(tileDef.isStorage || tileDef.isFloor || tileDef.isLamp);
      if (keepBuilder) {
        tile.builderId = prev.builderId;
        tile.builderName = prev.builderName || '';
      }
    }

    if (!this._generatingMap && (
      tileDef === T.WATER || (prev && prev.type === T.WATER) ||
      tileDef === T.WOOD_BRIDGE || tileDef === T.STONE_BRIDGE ||
      (prev && (prev.type === T.WOOD_BRIDGE || prev.type === T.STONE_BRIDGE))
    )) {
      this._hasBridgeCacheTick = -999;
      if (tileDef === T.WATER || (prev && prev.type === T.WATER)) {
        this._landCompDirty = true;
      }
    }

    const cellIdx = y * this.w + x;
    const prevIsWall = Boolean(prev && this.isWallTile(prev.type));
    const nextIsWall = this.isWallTile(tileDef);
    if (!this._generatingMap && this.porchLanternGrid) {
      if (prevIsWall && nextIsWall && this.porchLanternGrid[cellIdx] > 0) {
        tile.porchBuilderId = prev.porchBuilderId || prev.builderId || 0;
        tile.porchBuilderName = prev.porchBuilderName || prev.builderName || '';
        tile.lampOutReason = prev.lampOutReason || '';
        tile.lampSnuffedUntil = prev.lampSnuffedUntil || 0;
        tile.lampSnuffedById = prev.lampSnuffedById || 0;
        tile.lampSnuffedTick = prev.lampSnuffedTick !== undefined ? prev.lampSnuffedTick : -999;
      } else if (this.porchLanternGrid[cellIdx] > 0) {
        this.porchLanternGrid[cellIdx] = 0;
        this.lightDirty = true;
      }
    }
    if (!this._generatingMap) {
      const prevWasLamp = Boolean(prev && prev.type.isLamp);
      const nextIsLamp = Boolean(tileDef.isLamp);
      if (nextIsLamp) {
        if (prev && prev.isCivicLamp) {
          tile.isCivicLamp = true;
          tile.lampEstateId = 0;
        } else if (prev && prev.lampEstateId > 0) {
          tile.lampEstateId = prev.lampEstateId;
        } else if (this.lotEstateGrid && this.lotEstateGrid[cellIdx] > 0) {
          tile.lampEstateId = this.lotEstateGrid[cellIdx];
        }
      }
      if (!prevWasLamp && nextIsLamp) {
        this.stats.streetLamps = (this.stats.streetLamps || 0) + 1;
      } else if (prevWasLamp && !nextIsLamp) {
        this.stats.streetLamps = Math.max(0, (this.stats.streetLamps || 0) - 1);
      }
    }
    if (!this._generatingMap && (
        Boolean(tileDef.isLamp || tileDef === T.CAMPFIRE || tileDef === T.HEARTH || tileDef === T.BLOOMERY || tileDef === T.MEMORIAL) ||
        Boolean(prev && (prev.type.isLamp || prev.type === T.CAMPFIRE || prev.type === T.HEARTH || prev.type === T.BLOOMERY || prev.type === T.MEMORIAL)) ||
        prevBarrier || nextBarrier)) {
      this.lightDirty = true;
    }

    if (prev && (prev.blazeId > 0 || prev.lastBlazeId > 0)) {
      tile.lastBlazeId = prev.blazeId > 0 ? prev.blazeId : prev.lastBlazeId;
      tile.lastBlazeTick = prev.blazeId > 0 ? this.tickCount : prev.lastBlazeTick;
    }

    if (!this._generatingMap && (tileDef === T.GRASS || tileDef === T.TREE || tileDef === T.BERRY_BUSH || tileDef === T.WATER)) {
      this.ruinEstateGrid[y * this.w + x] = 0;
    }

    if (!this._generatingMap) {
      if (prev && (prev.type === T.TREE || prev.hadTreeStump) &&
          (tileDef === T.GRASS || tileDef === T.DIRT || tileDef === T.ASH)) {
        tile.hadTreeStump = true;
      }
      if (this.roadGrid) {
        const prevRoad = this.roadGrid[cellIdx];
        if (tileDef === T.COBBLE_ROAD) {
          if (prevRoad === 1) this.stats.dirtPaths = Math.max(0, (this.stats.dirtPaths || 0) - 1);
          if (prevRoad !== 2) this.stats.cobbleRoads = (this.stats.cobbleRoads || 0) + 1;
          if (prevRoad !== 2) this._roadRev = (this._roadRev || 0) + 1;
          this.roadGrid[cellIdx] = 2;
          if (this.roadBuiltDayGrid && this.roadBuiltDayGrid[cellIdx] === 0) {
            this.roadBuiltDayGrid[cellIdx] = this.day || 1;
          }
        } else if (tileDef === T.PACKED_ROAD) {
          if (this.roadBuiltDayGrid && this.roadBuiltDayGrid[cellIdx] === 0) {
            this.roadBuiltDayGrid[cellIdx] = this.day || 1;
          }
        } else if (tileDef === T.DIRT && prevRoad === 1) {
          tile.isRoadDirt = true;
          if (this.roadBuiltDayGrid && this.roadBuiltDayGrid[cellIdx] === 0) {
            this.roadBuiltDayGrid[cellIdx] = this.day || 1;
          }
        } else if (prevRoad > 0) {
          if (prevRoad === 1) this.stats.dirtPaths = Math.max(0, (this.stats.dirtPaths || 0) - 1);
          else if (prevRoad === 2) this.stats.cobbleRoads = Math.max(0, (this.stats.cobbleRoads || 0) - 1);
          this.roadGrid[cellIdx] = 0;
          if (this.roadBuiltDayGrid) this.roadBuiltDayGrid[cellIdx] = 0;
          this._roadRev = (this._roadRev || 0) + 1;
          if (this.trafficGrid && tileDef !== T.GRASS && tileDef !== T.DIRT) {
            this.trafficGrid[cellIdx] = 0;
          }
        }
      }

      // v1.2.0: Maintain active cairn index & inflict -0.65 desecration trust penalty if a cairn is destroyed without re-interment!
      const prevWasMemorial = Boolean(prev && prev.type === T.MEMORIAL);
      const nextIsMemorial = tileDef === T.MEMORIAL;
      if (prevWasMemorial && !nextIsMemorial) {
        if (this._activeCairns) {
          for (let ci = this._activeCairns.length - 1; ci >= 0; ci--) {
            if (this._activeCairns[ci].x === x && this._activeCairns[ci].y === y) {
              this._activeCairns.splice(ci, 1);
            }
          }
        }
        if (!this._reinterringCairn) {
          this.handleCairnDesecration(x, y, prev, builderNpc);
        }
      } else if (!prevWasMemorial && nextIsMemorial) {
        if (!this._activeCairns) this._activeCairns = [];
        let exists = false;
        for (let ci = 0; ci < this._activeCairns.length; ci++) {
          if (this._activeCairns[ci].x === x && this._activeCairns[ci].y === y) {
            exists = true;
            break;
          }
        }
        if (!exists) this._activeCairns.push({ x, y });
      }
      // v1.7.2 / v1.7.8a: Clear stale specialist prop errands when a prop tile is destroyed/overwritten
      const prevWasSpecProp = Boolean(prev && this.isSpecialistPropTile(prev.type));
      if (prevWasSpecProp && prev.type !== tileDef && this._npcsRef) {
        for (let ni = 0; ni < this._npcsRef.length; ni++) {
          const on = this._npcsRef[ni];
          if (!on || !on.alive) continue;
          if ((on._errandDomain === 'morgue_slab' || on._errandDomain === 'eureka_ledger') &&
              on._errandSpotX === x && on._errandSpotY === y && on.clearWorkErrand) {
            on.clearWorkErrand(on._errandDomain);
          }
        }
      }
    }
    this._syncTileRegistry(x, y, cellIdx, prev ? prev.type : null, tileDef);

    if (prev && !prevBarrier && !nextBarrier) {
      tile.isIndoors = prev.isIndoors;
      tile.roomId = prev.roomId;
    }
    if (prev && prev.crimeScene && tileDef !== T.WATER) {
      tile.crimeScene = prev.crimeScene;
    }

    if (preserveStorage && tile.storage) {
      tile.storage.berries = preserveStorage.berries || 0;
      tile.storage.rations = preserveStorage.rations || 0;
      tile.storage.wood = preserveStorage.wood || 0;
      tile.storage.stone = preserveStorage.stone || 0;
      tile.storage.grain = preserveStorage.grain || 0;
      tile.storage.smokedMeat = preserveStorage.smokedMeat || 0;
      tile.storage.curedLeather = preserveStorage.curedLeather || 0;
      tile.storage.rawFish = preserveStorage.rawFish || 0;
      tile.storage.smokedFish = preserveStorage.smokedFish || 0;
      tile.storage.fishSmokeProgress = preserveStorage.fishSmokeProgress || 0;
      tile.storage.ore = preserveStorage.ore || 0;
      tile.storage.ingot = preserveStorage.ingot || 0;
      tile.storage.hardwood = preserveStorage.hardwood || 0;
      tile.storage.ashlar = preserveStorage.ashlar || 0;
      tile.storage.estateId = preserveStorage.estateId || 0;
      tile.storage.isEstateLarder = Boolean(preserveStorage.isEstateLarder);
      tile.storage.smokemasterUntil = preserveStorage.smokemasterUntil || 0;
      tile.storage.ownerId = preserveStorage.ownerId || 0;
      tile.storage.campX = preserveStorage.campX !== undefined ? preserveStorage.campX : -1;
      tile.storage.campY = preserveStorage.campY !== undefined ? preserveStorage.campY : -1;
    } else if (tile.storage && builderNpc && builderNpc.id && !tile.storage.ownerId) {
      tile.storage.ownerId = builderNpc.id;
    }
    this.grid[y][x] = tile;
    tile.frontierLocked = Boolean(this.unlockedTileGrid && this.unlockedTileGrid[cellIdx] === 0);
    if (!this._generatingMap && prev &&
        (prev.type === T.TREE || prev.type === T.IRONWOOD_TREE) &&
        (tileDef === T.GRASS || tileDef === T.DIRT || tileDef === T.STUMP)) {
      if (this.stats) this.stats.treesCleared = (this.stats.treesCleared || 0) + 1;
    }
    if (this.clearGrid && this._clearTileCount > 0 && this.clearGrid[cellIdx] === 1 &&
        this.isTileClearable && !this.isTileClearable(x, y, this._npcsRef)) {
      if (this.clearSingleClearMark) {
        this.clearSingleClearMark(x, y);
      } else {
        this.clearGrid[cellIdx] = 0;
        this._clearTileCount = Math.max(0, this._clearTileCount - 1);
        if (this._zoneCounts) this._zoneCounts.clear = Math.max(0, this._zoneCounts.clear - 1);
        this._zoneOverlayDirty = true;
      }
    }
    if (Sim.DVR && Sim.DVR.onTileChange && !this._generatingMap) {
      Sim.DVR.onTileChange(this.tickCount, cellIdx, tileDef.id);
    }
    this.markTerrainDirtyRect(x, y, x, y, Boolean(softTerrainDirty && !prevBarrier && !nextBarrier), 3);

    if (!this._generatingMap && !this._recalculatingRooms && (!prev || prev.type !== tileDef)) {
      if (prevBarrier || nextBarrier || ((prev && prev.isIndoors) && (prevFurn || nextFurn))) {
        this.recalculateRooms();
      }
    }
    if (!this._generatingMap && prevIsWall && !nextIsWall && this.pruneOrphanedLaundryLines) {
      this.pruneOrphanedLaundryLines();
    }
    if (!this._generatingMap && this.intersectionAnchors && this.intersectionAnchors.length > 0 && this.pruneOrphanedIntersectionAnchors) {
      const prevWasRoadType = Boolean(prev && (prev.type === T.COBBLE_ROAD || prev.type === T.PACKED_ROAD || (prev.type === T.DIRT && prev.isRoadDirt)));
      const nextIsRoadType = (tileDef === T.COBBLE_ROAD || tileDef === T.PACKED_ROAD || Boolean(tile.isRoadDirt));
      if (prevWasRoadType || nextIsRoadType || nextIsWall) {
        this.pruneOrphanedIntersectionAnchors();
      }
    }
    if (!this._generatingMap && !this._mutatingPlayerProp && prev && prev.playerPropId > 0 && !tileDef.isPlayerPlaceable) {
      if (this.destroyPlayerProp) {
        this.destroyPlayerProp(prev.playerPropId, {
          reason: prev.onFire ? 'fire' : 'destroyed',
          skipX: x,
          skipY: y
        });
      }
    }
  }

  renameNpc(npc, rawNewName, npcs = null) {
    if (!npc) return false;
    const newName = String(rawNewName || '').replace(/\s+/g, ' ').trim().slice(0, 18);
    if (!newName || newName === npc.name) return false;
    const oldName = npc.name;
    const roster = npcs || this._npcsRef || [];

    npc.name = newName;
    npc._plateKey = '';
    npc._pinLabelKey = '';
    if (npc.bubble) npc.bubble.boxW = 0;

    if (this.recentDeathsByName && this.recentDeathsByName[oldName] !== undefined && !npc.alive) {
      this.recentDeathsByName[newName] = this.recentDeathsByName[oldName];
      delete this.recentDeathsByName[oldName];
    }
    if (this.honoredNames && this.honoredNames[oldName]) {
      this.honoredNames[newName] = true;
      delete this.honoredNames[oldName];
    }

    // Update Dynasty Houses founded by this villager
    const newHouseName = `House of ${newName}`;
    for (let e = 0; e < this.estates.length; e++) {
      const est = this.estates[e];
      if (!est) continue;
      if (est.founderId === npc.id) {
        est.founderName = newName;
        est.houseName = newHouseName;
      }
    }
    if (this.estateHistory) {
      for (const eidStr in this.estateHistory) {
        const hist = this.estateHistory[eidStr];
        if (!hist) continue;
        if (hist.founderId === npc.id) {
          hist.founderName = newName;
          hist.houseName = newHouseName;
        }
        if (hist.lastOwnerIds && hist.lastOwnerIds.indexOf(npc.id) !== -1 && hist.lastOwnerNames) {
          hist.lastOwnerNames = hist.lastOwnerNames.split(oldName).join(newName);
        }
      }
    }

    // Update Tile builders, Porch lantern builders & Memorial Cairns
    for (let y = 0; y < this.h; y++) {
      const row = this.grid[y];
      for (let x = 0; x < this.w; x++) {
        const t = row[x];
        if (t.builderId === npc.id || t.builderName === oldName) t.builderName = newName;
        if (t.porchBuilderId === npc.id || t.porchBuilderName === oldName) t.porchBuilderName = newName;
        if (t.cultivatorId === npc.id || t.cultivatorName === oldName) t.cultivatorName = newName;
        if (t.ledgerAuthorName === oldName && (t.builderId === npc.id || t.cultivatorId === npc.id)) {
          t.ledgerAuthorName = newName;
        }
        if (t.type === Sim.CONFIG.TILES.MEMORIAL) {
          if (t.memorialFor === oldName) t.memorialFor = newName;
          if (t.memorial) {
            if (t.memorial.name === oldName) t.memorial.name = newName;
            if (t.memorial.erectedBy === oldName) t.memorial.erectedBy = newName;
          }
        }
      }
    }

    // Update peer references, children's parent tuples & Dynasty House members
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o) continue;
      if (o.dynastyFounderId === npc.id) {
        o.dynastyHouseName = newHouseName;
      }
      if (o.latePartnerName === oldName) o.latePartnerName = newName;
      if (o.griefTargetName === oldName) o.griefTargetName = newName;
      if (o.pendingMemorial && o.pendingMemorial.name === oldName) o.pendingMemorial.name = newName;
      if (o.parents && o.parentIds) {
        if (o.parentIds[0] === npc.id) o.parents[0] = newName;
        if (o.parentIds[1] === npc.id) o.parents[1] = newName;
      } else if (o.parents) {
        if (o.parents[0] === oldName) o.parents[0] = newName;
        if (o.parents[1] === oldName) o.parents[1] = newName;
      }
    }

    // Update open Tribunal dockets, Crime Scenes, & active Blazes
    if (this.activeCases) {
      for (let i = 0; i < this.activeCases.length; i++) {
        const c = this.activeCases[i];
        if (!c) continue;
        if (c.topSuspectId === npc.id) c.topSuspectName = newName;
        if (c.victimId === npc.id) {
          c.victimName = c.crimeType === 'arson'
            ? String(c.victimName || newName).split(oldName).join(newName)
            : newName;
        } else if (c.crimeType === 'arson' && c.victimName && c.victimName.indexOf(oldName) !== -1) {
          c.victimName = c.victimName.split(oldName).join(newName);
        }
      }
    }
    if (this.crimeScenes) {
      for (let i = 0; i < this.crimeScenes.length; i++) {
        const cs = this.crimeScenes[i];
        if (!cs) continue;
        if (cs.victimId === npc.id) cs.victimName = newName;
      }
    }
    if (this.activeBlazes) {
      for (let i = 0; i < this.activeBlazes.length; i++) {
        const b = this.activeBlazes[i];
        if (b && b.actorId === npc.id) b.actorName = newName;
      }
    }

    this._estateResCacheTick = -999;
    this._dangerForecastTick = -999;
    this.refreshEstateResidentCache(roster);

    const dyn = this.getNpcDynastyInfo(npc, roster);
    if (Sim.Logger) {
      Sim.Logger.record('RENAME', `Renamed villager ${oldName} -> ${newName}`, {
        oldName,
        newName,
        npcId: npc.id,
        calling: npc.calling || 'Villager',
        houseName: dyn ? dyn.houseName : null,
        day: this.day
      }, this);
    }
    return true;
  }

  getDangerForecast(npcs = null, force = false) {
    const roster = npcs || this._npcsRef || [];
    if (!force && this._dangerForecastCache && (this.tickCount - (this._dangerForecastTick || -999)) < 20) {
      return this._dangerForecastCache;
    }
    this._dangerForecastTick = this.tickCount;
    this.refreshEstateResidentCache(roster);

    const hotspots = [];
    let tensionScore = 0;
    const coolDays = Sim.CONFIG.FEUD_COOL_DAYS || 18;

    // 1. Feuding Estate Border Flashpoints
    if (this.feudPairs) {
      for (const pairKey in this.feudPairs) {
        const ageDays = this.day - this.feudPairs[pairKey];
        if (ageDays >= coolDays) continue;
        const sep = pairKey.indexOf(':');
        if (sep <= 0) continue;
        const ea = Number(pairKey.slice(0, sep));
        const eb = Number(pairKey.slice(sep + 1));
        const estA = this.getEstateById(ea);
        const estB = this.getEstateById(eb);
        if (!estA || !estB) continue;

        const resA = this._estateResCache[ea];
        const resB = this._estateResCache[eb];
        const sideInfoA = (this.formatFeudSideLabel && ea >= 1000) ? this.formatFeudSideLabel(ea, roster) : null;
        const sideInfoB = (this.formatFeudSideLabel && eb >= 1000) ? this.formatFeudSideLabel(eb, roster) : null;
        const dispA = this.getEstateDisplayName ? this.getEstateDisplayName(ea, roster) : `Estate #${ea}`;
        const dispB = this.getEstateDisplayName ? this.getEstateDisplayName(eb, roster) : `Estate #${eb}`;
        const nameA = sideInfoA ? sideInfoA.label : ((resA && resA.leadOwnerName) ? resA.leadOwnerName : dispA);
        const nameB = sideInfoB ? sideInfoB.label : ((resB && resB.leadOwnerName) ? resB.leadOwnerName : dispB);
        const titleA = sideInfoA ? sideInfoA.shortLabel : dispA;
        const titleB = sideInfoB ? sideInfoB.shortLabel : dispB;

        const ax0 = estA.lotMinX !== undefined ? estA.lotMinX : estA.minX - 2;
        const ay0 = estA.lotMinY !== undefined ? estA.lotMinY : estA.minY - 2;
        const ax1 = estA.lotMaxX !== undefined ? estA.lotMaxX : estA.maxX + 2;
        const ay1 = estA.lotMaxY !== undefined ? estA.lotMaxY : estA.maxY + 2;
        const bx0 = estB.lotMinX !== undefined ? estB.lotMinX : estB.minX - 2;
        const by0 = estB.lotMinY !== undefined ? estB.lotMinY : estB.minY - 2;
        const bx1 = estB.lotMaxX !== undefined ? estB.lotMaxX : estB.maxX + 2;
        const by1 = estB.lotMaxY !== undefined ? estB.lotMaxY : estB.maxY + 2;

        const gapX = Math.max(0, Math.max(ax0 - bx1, bx0 - ax1));
        const gapY = Math.max(0, Math.max(ay0 - by1, by0 - ay1));
        const lotDist = gapX + gapY;
        const midX = Math.round(((estA.minX + estA.maxX) * 0.5 + (estB.minX + estB.maxX) * 0.5) * 0.5);
        const midY = Math.round(((estA.minY + estA.maxY) * 0.5 + (estB.minY + estB.maxY) * 0.5) * 0.5);

        let risk = Math.max(20, 62 - lotDist * 3 - ageDays * 2);
        if (lotDist <= 2) risk += 18;
        tensionScore += Math.round(risk * 0.35);

        hotspots.push({
          kind: 'feud',
          score: risk,
          riskLabel: risk >= 65 ? 'High Clash Risk' : 'Turf Friction',
          riskColor: risk >= 65 ? '#f87171' : '#fbbf24',
          title: (ea >= 1000 || eb >= 1000) ? `${titleA} & ${titleB}` : `${titleA} & ${titleB} Border`,
          detail: `${nameA} vs ${nameB} (Active ${ageDays}d / ${coolDays}d cool)`,
          x: Math.max(0, Math.min(this.w - 1, midX)),
          y: Math.max(0, Math.min(this.h - 1, midY)),
          estateId: ea,
          npcId: 0
        });
      }
    }

    // 2. Volatile Armed Citizens, Active Stalkers & Outlands Raiders
    const isDarkNow = this.isNightDark ? this.isNightDark() : (this.hour >= 19.5 || this.hour < 5.5);
    let snuffedSpot = null;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isImprisoned) continue;
      let worstGrudge = 0;
      for (const k in n.trust) {
        if (n.trust[k] < worstGrudge) worstGrudge = n.trust[k];
      }
      const isRaider = n.isExiled;
      const isCond = n.isCondemned;
      const isStalking = n._stalkTargetId > 0 && this.tickCount < (n._stalkTetherUntil || 0);
      const isVolatileTrait = n.hasTrait && (n.hasTrait('bloodthirsty') || n.hasTrait('vengeful') || n.hasTrait('pyromaniac') || n.hasTrait('brawler'));
      const armedRisk = (n.tool && n.tool !== 'none') ? 10 : 0;

      if (!isRaider && !isCond && !isStalking && !isVolatileTrait && worstGrudge > -0.60) continue;

      let risk = 22 + armedRisk;
      if (isCond) risk += 38;
      if (isRaider) risk += 34;
      if (isStalking || n.combatTargetId > 0) risk += 28;
      if (n.hasTrait && n.hasTrait('bloodthirsty') && (n.darkUrge || 0) >= 0.45) risk += 24;
      if (n.hasTrait && n.hasTrait('pyromaniac') && (n.pyroUrge || 0) >= 0.50) risk += 20;
      if (n.vendettaTargetId > 0 || worstGrudge <= -0.60) risk += 16;

      tensionScore += isRaider || isCond || isStalking ? 20 : 9;

      const reason = isCond
        ? 'Condemned fugitive at large'
        : (isRaider
          ? 'Banished outcast inside valley bounds'
          : (isStalking
            ? 'Actively stalking a target'
            : (n.hasTrait('bloodthirsty')
              ? `Armed ${(Sim.CONFIG.TOOLS[n.tool] || Sim.CONFIG.TOOLS.none).name} • Bloodthirsty`
              : (n.hasTrait('pyromaniac') ? 'Restless Pyromaniac urge' : 'Deep grudge (< -0.60)'))));
      hotspots.push({
        kind: 'volatile',
        score: risk,
        riskLabel: risk >= 64 ? 'Imminent Threat' : 'Volatile Agent',
        riskColor: risk >= 64 ? '#ef4444' : '#fb923c',
        title: `${n.name} (${n.getRoleLabel ? n.getRoleLabel() : (n.calling || 'Villager')})`,
        detail: `${reason} at (${n.x},${n.y})`,
        x: n.x,
        y: n.y,
        npcId: n.id,
        estateId: 0
      });
    }

    // 2b. v1.3.0 Fraying Psyche Snap Risks (clean or stressed villagers with psyche < 25 + deep grudge < -0.75)
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.isFrayingSnapRisk || !n.isFrayingSnapRisk(roster)) continue;
      let worstGrudge = 0;
      let worstEnemy = null;
      for (const k in n.trust) {
        const peer = roster[Number(k) - 1];
        if (!peer || !peer.alive || peer.isOffMap) continue;
        if (n.trust[k] < worstGrudge) {
          worstGrudge = n.trust[k];
          worstEnemy = peer;
        }
      }
      if (!worstEnemy || worstGrudge >= -0.75) continue;
      const pVal = Math.round(n.psyche || 0);
      tensionScore += 14;
      hotspots.push({
        kind: 'snap',
        score: 76 + (25 - pVal) * 1.4,
        riskLabel: 'SNAP RISK',
        riskColor: '#f43f5e',
        title: `${n.name} — Psyche Fraying (${pVal}%)`,
        detail: `Psyche ${pVal}/100 • Bitter grudge vs ${worstEnemy.name} (${worstGrudge.toFixed(2)})`,
        x: n.x,
        y: n.y,
        npcId: n.id,
        estateId: 0
      });
    }

    // 3. Dark Ambush Corridors (Snuffed lamps or dark paths beside feuding yards)
    if (this.porchLanternGrid || this.roadGrid) {
      let darkPathCount = 0;
      let sampleX = -1;
      let sampleY = -1;
      for (let y = 1; y < this.h - 1; y++) {
        const rOff = y * this.w;
        for (let x = 1; x < this.w - 1; x++) {
          const idx = rOff + x;
          const tile = this.grid[y][x];
          const snuffed = (tile.type.isLamp && tile.lampOutReason === 'snuffed') || (this.porchLanternGrid && this.porchLanternGrid[idx] === 2);
          if (snuffed && !snuffedSpot) {
            snuffedSpot = { x, y };
          }
          const isPath = (this.roadGrid && this.roadGrid[idx] > 0) || tile.traffic >= 0.30;
          const lv = this.lightGrid ? this.lightGrid[idx] : 0;
          if (isPath && lv < 51 && isDarkNow) {
            let nearFeud = false;
            const lotEid = this.lotEstateGrid ? this.lotEstateGrid[idx] : 0;
            if (lotEid > 0 && this._estateResCache[lotEid] && this._estateResCache[lotEid].feudEstateIds.length > 0) {
              nearFeud = true;
            }
            if (nearFeud) {
              darkPathCount++;
              if (sampleX < 0) { sampleX = x; sampleY = y; }
            }
          }
        }
      }
      if (snuffedSpot) {
        tensionScore += 18;
        hotspots.push({
          kind: 'ambush',
          score: 58,
          riskLabel: 'Sabotaged Light',
          riskColor: '#c084fc',
          title: `Snuffed Lamp Blind Spot (${snuffedSpot.x},${snuffedSpot.y})`,
          detail: 'Deliberately darkened corridor—watch for night ambush',
          x: snuffedSpot.x,
          y: snuffedSpot.y,
          npcId: 0,
          estateId: 0
        });
      } else if (darkPathCount >= 2 && sampleX >= 0) {
        tensionScore += 12;
        hotspots.push({
          kind: 'ambush',
          score: 42 + Math.min(20, darkPathCount * 2),
          riskLabel: 'Ambush Corridor',
          riskColor: '#a855f7',
          title: `Unlit Feud Corridor (${sampleX},${sampleY})`,
          detail: `${darkPathCount} dark road tiles bordering feuding lots`,
          x: sampleX,
          y: sampleY,
          npcId: 0,
          estateId: 0
        });
      }
    }

    if (this.activeCases && this.activeCases.length > 0) {
      tensionScore += this.activeCases.length * 14;
    }

    hotspots.sort((a, b) => b.score - a.score);
    const topHotspots = hotspots.slice(0, 3);
    const clampedScore = Math.max(0, Math.min(100, tensionScore));
    const tensionLevel = clampedScore >= 68
      ? 'Critical'
      : (clampedScore >= 42 ? 'Elevated' : (clampedScore >= 18 ? 'Guarded' : 'Low'));
    const tensionColor = clampedScore >= 68
      ? '#ef4444'
      : (clampedScore >= 42 ? '#f97316' : (clampedScore >= 18 ? '#fbbf24' : '#4ade80'));

    this._dangerForecastCache = {
      tensionScore: clampedScore,
      tensionLevel,
      tensionColor,
      hotspots: topHotspots
    };
    return this._dangerForecastCache;
  }

  hasLivingVillageAdult() {
    const roster = this._npcsRef;
    if (!roster || roster.length === 0) return true;
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (o && o.alive && o.getStage() !== 'Child' && !o.isExiled && !o.isCondemned) {
        return true;
      }
    }
    return false;
  }

  getTimeString() {
    const hh = String(Math.floor(this.hour)).padStart(2, '0');
    const mm = String(Math.floor((this.hour % 1) * 60)).padStart(2, '0');
    return `Y${this.year} ${this.season} (D${this.day}), ${hh}:${mm}`;
  }

  step() {
    if (this.surveyMode) return;
    this.tickCount++;
    this.recentEvents.length = 0;

    let rolledMidnight = false;
    const prevHour = this.hour;
    this.hour += 1 / Sim.CONFIG.TICKS_PER_HOUR;
    if (this.hour >= 24) {
      this.hour -= 24;
      this.day++;
      rolledMidnight = true;
      this.updateSeasonFromDay(true);
    } else {
      const dps = Sim.CONFIG.DAYS_PER_SEASON || 7;
      const dayInSeason = ((this.day - 1) % dps) + (this.hour / 24);
      this.seasonProgress = Math.max(0, Math.min(1, dayInSeason / dps));
    }
    if (prevHour < 18.0 && this.hour >= 18.0) {
      this.onDuskLampCycleStart();
    } else if (prevHour < 6.0 && this.hour >= 6.0) {
      this.lightDirty = true;
    }

    const targetAmbient = this.computeTargetAmbientTemp();
    this.ambientTemp += (targetAmbient - this.ambientTemp) * 0.12;

    if (this.exileAlertTimer > 0) {
      this.exileAlertTimer--;
      if (this.exileAlertTimer === 0) {
        this.exileAlertTargetId = 0;
      }
    }
    if (this.watchDispatchUntil > 0 && this.tickCount >= this.watchDispatchUntil) {
      this.watchDispatchKind = '';
      this.watchDispatchTargetId = 0;
      this.watchDispatchUntil = 0;
    }

    if (rolledMidnight) {
      if (!this.surveyMode && this.crossroadsUiAttached && !this.isCustomSeed && Sim.Meta && Sim.Meta.recordRunPeakDay) {
        Sim.Meta.recordRunPeakDay(this.day || 1);
      }
      if (this.checkSettledSpecialGuestCodexUnlocks) {
        this.checkSettledSpecialGuestCodexUnlocks(this._npcsRef, this.log);
      }
      this.stepDailyRoadDecay();
      this.stepOutlandsDaily(this.log);
      this.evaluateCrossroadsArrival(this._npcsRef, this.log);
      if (this.evaluateBoardingLoftGraduation) this.evaluateBoardingLoftGraduation(this._npcsRef, this.log);
      if (this.evaluateAbandonedBuildSites) this.evaluateAbandonedBuildSites(this._npcsRef, this.log);
      if (this.evaluateVacantEstateWatchdog) this.evaluateVacantEstateWatchdog(this._npcsRef, this.log);
      if (this.stepDailyAmbientMaturity) this.stepDailyAmbientMaturity(this._npcsRef);
      if (this.evaluateEncroachmentGrievances) this.evaluateEncroachmentGrievances(this._npcsRef, this.log);
      this.pruneGhostFeudPairs(this._npcsRef);
      this.evaluateEmergentClans(this._npcsRef, this.log);
      this.evaluateCouncilElections(this._npcsRef, this.log);
      this.evaluateCemeteryProposal(this._npcsRef, this.log);
      this.evaluateTavernCharterProposal(this._npcsRef, this.log);
      if (this.evaluateZoningOrdinanceProposal) this.evaluateZoningOrdinanceProposal(this._npcsRef, this.log);
      if (this.evaluateCivicPetition) this.evaluateCivicPetition(this._npcsRef, this.log);
      if (this.evaluateCivicMilestones) this.evaluateCivicMilestones(this._npcsRef, this.log);
      if (this.evaluateSpecialistSuccession) this.evaluateSpecialistSuccession(this._npcsRef, this.log);
      if (this.evaluateSectorManagers) this.evaluateSectorManagers(this._npcsRef, this.log);
      if (this.evaluateGravetenderWatchdog) this.evaluateGravetenderWatchdog(this._npcsRef, this.log);
      if (this.evaluateLowPopCaravan) this.evaluateLowPopCaravan(this._npcsRef, this.log);
      if (Sim.Logger && this._npcsRef) {
        Sim.Logger.recordDailySnapshot(this, this._npcsRef);
      }
    }

    if ((this.tickCount % 60 === 0) && this._npcsRef) {
      if (this.pruneOrphanedDoorsAndLamps) this.pruneOrphanedDoorsAndLamps(this._npcsRef);
      if (this.pruneConstructionJobs) this.pruneConstructionJobs(this._npcsRef);
      this.evaluateCivicCallingVacancies(this._npcsRef, this.log);
      if (this.ensureMasonAvailable) this.ensureMasonAvailable(this._npcsRef, this.log);
      if (this.evaluateCivicMilestones) this.evaluateCivicMilestones(this._npcsRef, this.log);
    }
    if ((this.tickCount % 30 === 0) && this.civicPetition && this.civicPetition.active && this.evaluateCivicPetition) {
      this.evaluateCivicPetition(this._npcsRef, this.log);
    }
    if (this.activeVoteSession && this._npcsRef) {
      this.stepActiveVoteSession(this._npcsRef, this.log);
    }
    if (this.activeTribunalHearing && this._npcsRef) {
      this.stepActiveTribunalHearing(this._npcsRef, this.log);
    }
    if ((this.tickCount % 70 === 0) && this._npcsRef) {
      this.evaluateEmergentClans(this._npcsRef, this.log);
      this.stepCouncilDecrees(this._npcsRef, this.log);
    }
    if ((this.tickCount % 100 === 0) && this._npcsRef && this.evaluateSectorDirectives) {
      this.evaluateSectorDirectives(this._npcsRef, this.log);
    }
    if ((this.tickCount % 120 === 0) && this._npcsRef && this.evaluateSectorManagers) {
      this.evaluateSectorManagers(this._npcsRef, this.log);
    }
    if ((this.tickCount % 120 === 0) && this._npcsRef && this.evaluateGravetenderWatchdog) {
      this.evaluateGravetenderWatchdog(this._npcsRef, this.log);
    }
    if (this.sectorCaucuses && this._npcsRef && this.stepSectorCaucuses) {
      this.stepSectorCaucuses(this._npcsRef, this.log);
    }
    if ((this.tickCount % 90 === 0) && this._npcsRef) {
      this.stepSocieties(this._npcsRef, this.log);
    } else if (this.societies && this.societies.length > 0 && this._npcsRef && this.stepCultDarkSmite) {
      for (let si = 0; si < this.societies.length; si++) {
        const sc = this.societies[si];
        if (sc && sc.active && !sc.dismantled && sc.type === 'cult' && sc.darkSmiteOmen && sc.darkSmiteOmen.active) {
          this.stepCultDarkSmite(sc, this._npcsRef, this.log);
        }
      }
    }
    if (Sim.SpecialAbilities && Sim.SpecialAbilities.stepWorld && this._npcsRef) {
      Sim.SpecialAbilities.stepWorld(this, this._npcsRef, this.log);
    }
    if (Sim.Pets && Sim.Pets.stepPets && this._npcsRef) {
      Sim.Pets.stepPets(this, this._npcsRef, this.log);
    }
    if (this.tickCount % 35 === 0) {
      this.decayCrimeHeat();
    }

    if ((this.tickCount % 20 === 0) && this._npcsRef && this._activeCairns && this._activeCairns.length > 0) {
      this.stepMorbidUnease(this._npcsRef);
    }
    if ((this.tickCount % 20 === 0) && this._npcsRef) {
      this.stepCultivatorPlots(this._npcsRef);
    }
    if ((this.tickCount % 10 === 0) && this.stepFishShoalsAndTraps) {
      this.stepFishShoalsAndTraps(this._npcsRef);
    }

    if ((this.hour >= 19.0 || this.hour < 3.5) && (this.tickCount % 45 === 0) && this._npcsRef) {
      this.trySpawnNocturnalExileIncursion(this._npcsRef, this.log);
    }

    this.windAngle += (Math.random() - 0.5) * 0.08;
    this.windSpeed = Math.max(0.1, Math.min(1.55, this.windSpeed + (Math.random() - 0.49) * 0.06));

    this.weatherTimer--;
    if (this.weatherTimer <= 0) {
      const roll = Math.random();
      const prev = this.weather;
      if (this.season === 'Winter') {
        // ~56% Snow & Blizzard cycles in Winter so real storms visibly blanket the valley!
        this.weather = roll < 0.44 ? 'Clear' : 'Snow';
        if (this.weather === 'Snow' && Math.random() < 0.42) {
          this.windSpeed = Math.max(this.windSpeed, 1.05 + Math.random() * 0.45);
        }
      } else if (this.season === 'Spring') {
        if (roll < 0.46) this.weather = 'Clear';
        else if (roll < 0.92) this.weather = 'Rain';
        else this.weather = 'Drought';
      } else if (this.season === 'Summer') {
        if (roll < 0.52) this.weather = 'Clear';
        else if (roll < 0.70) this.weather = 'Rain';
        else this.weather = 'Drought';
      } else {
        // Autumn
        if (roll < 0.50) this.weather = 'Clear';
        else if (roll < 0.90) this.weather = 'Rain';
        else this.weather = 'Drought';
      }

      this.weatherTimer = 180 + Math.floor(Math.random() * 220);
      if (this.weather !== prev) {
        if (this.weather === 'Rain') this.log('Dark clouds roll in—steady rain begins soaking the land.', 'season');
        else if (this.weather === 'Snow') {
          this.log(
            this.windSpeed > 1.0
              ? 'BLIZZARD! Fierce winter gusts drive heavy snowdrifts across the valley!'
              : 'Bitter grey clouds gather—heavy snow begins blanketing the valley.',
            'season'
          );
        }
        else if (this.weather === 'Drought') this.log('A dry heatwave settles in; moisture is evaporating fast.', 'season');
        else this.log('The skies clear up.', 'season');
      }
    }

    this.stepCrimeScenes();
    this.stepWildlife(this._npcsRef);
    this.stepDroughtWildfire();
    if (this.funAuraDirty && this.recomputeFunAuraGrid) this.recomputeFunAuraGrid();
    if (this.tomatoThrows) {
      for (let ti = 0; ti < this.tomatoThrows.length; ti++) {
        const tm = this.tomatoThrows[ti];
        if (tm && tm.active && this.tickCount >= tm.startTick + tm.durationTicks + 12) {
          tm.active = false;
        }
      }
    }
    if (this.anvilDrops) {
      for (let ai = 0; ai < this.anvilDrops.length; ai++) {
        const ad = this.anvilDrops[ai];
        if (ad && ad.active && this.tickCount >= ad.startTick + 120) {
          ad.active = false;
        }
      }
    }
    if (this.smiteStrikes) {
      for (let si = 0; si < this.smiteStrikes.length; si++) {
        const sm = this.smiteStrikes[si];
        if (sm && sm.active && this.tickCount >= sm.startTick + 90) {
          sm.active = false;
        }
      }
    }
    if (this.scorchMarks) {
      for (let mi = 0; mi < this.scorchMarks.length; mi++) {
        const sc = this.scorchMarks[mi];
        if (sc && sc.active && this.tickCount >= sc.endTick) {
          sc.active = false;
        }
      }
    }
    if (this._activeDroppedCoinCount > 0 && this.droppedCoins) {
      for (let ci = 0; ci < this.droppedCoins.length; ci++) {
        const dc = this.droppedCoins[ci];
        if (dc && dc.active && this.tickCount >= dc.expireTick) {
          dc.active = false;
          this._activeDroppedCoinCount = Math.max(0, this._activeDroppedCoinCount - 1);
        }
      }
    }
    if (this.stepDuelingArenas) this.stepDuelingArenas(this._npcsRef, this.log);
    if (this.stepMarketDay) this.stepMarketDay(this._npcsRef, this.log);
    this.stepPhysics();
  }

  recordAnvilDrop(x, y, victimId = 0) {
    if (!this.anvilDrops || this.anvilDrops.length === 0) return null;
    const head = (this._anvilDropHead | 0) % this.MAX_ANVIL_DROPS;
    const slot = this.anvilDrops[head];
    this._anvilDropHead = (head + 1) % this.MAX_ANVIL_DROPS;
    slot.active = true;
    slot.x = x | 0;
    slot.y = y | 0;
    slot.startTick = this.tickCount | 0;
    slot.victimId = victimId | 0;
    return slot;
  }

  createDefaultCrossroads() {
    return {
      active: false,
      eventId: 0,
      openedDay: 0,
      openedTick: 0,
      nextWaveDay: 4,
      entryX: -1,
      entryY: -1,
      autoChoiceIndex: 0,
      remainingSec: 20,
      totalSec: 20,
      scoutedBy: '',
      scoutName: '',
      lastOutcome: '',
      bands: []
    };
  }

  getCrossroadsScoutInfo(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    let watchmanName = '';
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.isCondemned) continue;
      if (n.geniusRole === 'Sleuth') {
        return { pierced: true, by: 'sleuth', scoutName: String(n.name || 'Sleuth') };
      }
      if (!watchmanName && n.calling === 'Watchman') {
        watchmanName = String(n.name || 'Watchman');
      }
    }
    if (watchmanName) {
      return { pierced: true, by: 'watchman', scoutName: watchmanName };
    }
    return { pierced: false, by: '', scoutName: '' };
  }

  pickCrossroadsEntryTile() {
    const T = Sim.CONFIG.TILES;
    const tcx = (this.spawnAnchorX !== undefined ? this.spawnAnchorX : (this.w >> 1));
    const tcy = (this.spawnAnchorY !== undefined ? this.spawnAnchorY : (this.h >> 1));
    let bestX = -1;
    let bestY = -1;
    let bestScore = -99999;
    const considerEdge = (ex, ey) => {
      if (this.isSafeWalkableBorderTile ? !this.isSafeWalkableBorderTile(ex, ey) : !this.inBounds(ex, ey)) return;
      const row = this.grid && this.grid[ey];
      const t = row ? row[ex] : null;
      if (!t || !t.type.walkable || t.onFire || t.isIndoors || t.type === T.WATER || t.type === T.CLIFF || t.type.isDoor) return;
      const roadBonus = (this.hasNearbyRoadTile && this.hasNearbyRoadTile(ex, ey, 3)) ? 30 : 0;
      const sc = roadBonus - (Math.abs(ex - tcx) + Math.abs(ey - tcy)) * 0.5;
      if (sc > bestScore) {
        bestScore = sc;
        bestX = ex;
        bestY = ey;
      }
    };
    const ub = this.unlockedBounds || { minX: 0, minY: 0, maxX: this.w, maxY: this.h };
    for (let x = ub.minX + 1; x < ub.maxX - 1; x += 2) {
      considerEdge(x, ub.minY + 1);
      considerEdge(x, ub.maxY - 2);
    }
    for (let y = ub.minY + 1; y < ub.maxY - 1; y += 2) {
      considerEdge(ub.minX + 1, y);
      considerEdge(ub.maxX - 2, y);
    }
    if (bestX < 0) {
      bestX = Math.max(1, Math.min(this.w - 2, tcx));
      bestY = Math.max(1, Math.min(this.h - 2, tcy));
    }
    return { x: bestX, y: bestY };
  }

  _pickCrossroadsUniqueName(roster, takenNames, wantGender, isFounderOrMigrant) {
    const taken = Object.create(null);
    for (let i = 0; i < takenNames.length; i++) {
      taken[String(takenNames[i]).toLowerCase()] = true;
    }
    let name = '';
    for (let tries = 0; tries < 10; tries++) {
      const cand = Sim.pickUniqueName
        ? Sim.pickUniqueName(roster, this, { isFounderOrMigrant, gender: wantGender })
        : Sim.CONFIG.NAMES[Math.floor(Math.random() * Sim.CONFIG.NAMES.length)];
      if (cand && !taken[String(cand).toLowerCase()]) {
        name = cand;
        break;
      }
    }
    if (!name) {
      const pool = Sim.CONFIG.NAMES || ['Alden', 'Bryn', 'Corin', 'Dael', 'Eira', 'Frida'];
      for (let i = 0; i < pool.length; i++) {
        const cand = pool[Math.floor(Math.random() * pool.length)];
        if (cand && !taken[String(cand).toLowerCase()]) {
          name = cand;
          break;
        }
      }
    }
    if (!name) name = `Wayfarer ${takenNames.length + 1}`;
    takenNames.push(name);
    return name;
  }

  _buildCrossroadsTraveler(roster, takenNames, opts) {
    const wantG = Math.random() < 0.5 ? 'F' : 'M';
    const name = this._pickCrossroadsUniqueName(roster, takenNames, wantG, opts.isFounderOrMigrant !== false);
    const isFem = (Sim.Appearances && Sim.Appearances.getGenderForName)
      ? (Sim.Appearances.getGenderForName(name) === 'F' ? 1 : 0)
      : (wantG === 'F' ? 1 : 0);
    const lookBits = (Sim.Appearances && Sim.Appearances.rollLookBits)
      ? Sim.Appearances.rollLookBits(name, Math.random, isFem)
      : 0;
    const isCommonfolk = Boolean(opts.isCommonfolk);
    let color;
    if (isCommonfolk) {
      const cfPal = Sim.CONFIG.COMMONFOLK_PALETTE || ['#6b6357', '#746c5c', '#5e6658', '#6e5c4f'];
      color = cfPal[Math.floor(Math.random() * cfPal.length)];
    } else {
      const hue = Math.floor(Math.random() * 210 + 18);
      const sat = Math.floor(28 + Math.random() * 18);
      const lit = Math.floor(39 + Math.random() * 10);
      color = `hsl(${hue}, ${sat}%, ${lit}%)`;
    }
    const traits = Array.isArray(opts.traits) ? opts.traits.slice() : [];
    return {
      name,
      isFemale: isFem,
      ageDays: Math.round((16 + Math.random() * 16) * 10) / 10,
      lookBits,
      color,
      isCommonfolk,
      preferredCalling: String(opts.preferredCalling || 'Villager'),
      aspiringGenius: String(opts.aspiringGenius || ''),
      traits,
      maskedTraitIndex: typeof opts.maskedTraitIndex === 'number' ? opts.maskedTraitIndex : -1,
      revealedBy: String(opts.revealedBy || ''),
      scoutName: String(opts.scoutName || '')
    };
  }

  _isVolatileCrossroadsTrait(tid) {
    if (tid === 'cold_blooded') return true;
    const td = Sim.TRAITS && Sim.TRAITS[tid];
    return Boolean(td && td.category === 'dark');
  }

  _rollSingleCrossroadsBand(roster, takenNames, scout) {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const sizeRoll = Math.random();
    const count = sizeRoll < 0.30 ? 1 : (sizeRoll < 0.78 ? 2 : 3);
    const callings = ['Villager', 'Villager', 'Mason', 'Provisioner', 'Healer', 'Hunter', 'Watchman', 'Hearth Priest', 'Grove Tender', 'Gravetender'];
    const mildPool = (Sim.CONFIG && Sim.CONFIG.COMMONFOLK_MILD_TRAITS) || ['stoic', 'caretaker', 'peacemaker', 'fleet_footed', 'gossip', 'glutton', 'ascetic', 'frostborn', 'smokemaster', 'festive'];
    const travelers = [];

    let darkCount = 0;
    let darkTravelers = 0;
    let craftCount = 0;
    let socialGoodCount = 0;
    let hasAspiring = '';
    let hasThiefTrait = false;

    for (let i = 0; i < count; i++) {
      const dna = {
        sociability: Math.random(),
        caution: Math.random(),
        industriousness: Math.random(),
        empathy: Math.random(),
        aggression: Math.random()
      };
      const isCommonfolk = i === 0 ? (Math.random() < 0.12) : (Math.random() < 0.20);
      let traits = [];
      if (isCommonfolk) {
        if (Math.random() < 0.28) traits.push('festive');
        else if (Math.random() < 0.72) traits.push(pick(mildPool));
        if (Math.random() < 0.18 && Sim.TRAIT_LIST && Sim.TRAIT_LIST.length > 0) {
          const extra = pick(Sim.TRAIT_LIST).id;
          if (extra && (!Sim.areTraitsCompatible || Sim.areTraitsCompatible(traits, extra))) {
            traits.push(extra);
          }
        }
      } else {
        traits = Sim.rollInitialTraits ? Sim.rollInitialTraits(dna, null, null) : [];
      }

      const preferredCalling = isCommonfolk ? 'Villager' : pick(callings);
      let aspiringGenius = '';
      if (!isCommonfolk && Math.random() < 0.16) {
        if (preferredCalling === 'Healer') aspiringGenius = 'Alchemist';
        else if (preferredCalling === 'Mason') aspiringGenius = 'Blacksmith';
        else if (preferredCalling === 'Provisioner' || preferredCalling === 'Grove Tender') aspiringGenius = 'Cultivator';
        else aspiringGenius = pick(['Alchemist', 'Blacksmith', 'Cultivator']);
      }
      if (aspiringGenius && !hasAspiring) hasAspiring = aspiringGenius;

      const volatileIndices = [];
      for (let ti = 0; ti < traits.length; ti++) {
        const tid = traits[ti];
        const td = Sim.TRAITS && Sim.TRAITS[tid];
        if (this._isVolatileCrossroadsTrait(tid)) {
          volatileIndices.push(ti);
          darkCount++;
          if (tid === 'covetous' || tid === 'poacher') hasThiefTrait = true;
        } else if (td && td.category === 'craft') {
          craftCount++;
        } else if (td && (td.id === 'caretaker' || td.id === 'peacemaker' || td.id === 'loyal' || td.id === 'festive' || td.id === 'stoic')) {
          socialGoodCount++;
        }
      }
      if (volatileIndices.length > 0) darkTravelers++;

      let maskedTraitIndex = -1;
      if (volatileIndices.length > 0 && Math.random() < 0.70) {
        maskedTraitIndex = pick(volatileIndices);
      }

      travelers.push(this._buildCrossroadsTraveler(roster, takenNames, {
        isCommonfolk,
        preferredCalling,
        aspiringGenius,
        traits,
        maskedTraitIndex,
        revealedBy: (maskedTraitIndex >= 0 && scout.pierced) ? scout.by : '',
        scoutName: (maskedTraitIndex >= 0 && scout.pierced) ? scout.scoutName : '',
        isFounderOrMigrant: !isCommonfolk
      }));
    }

    // Derive band classification & emergent flavor AFTER rolling
    let kind;
    let riskTag;
    let title;
    let subtitle;
    if (darkCount === 0) {
      kind = 'clean';
      riskTag = 'Clean';
      if (count === 1) {
        title = hasAspiring ? `Aspiring ${hasAspiring}` : 'Lone Pilgrim';
        subtitle = 'A quiet traveler seeking hearth and honest labor.';
      } else if (hasAspiring || craftCount >= 2) {
        title = 'Wandering Artisans';
        subtitle = hasAspiring
          ? `Skilled company carrying an aspiring ${hasAspiring}.`
          : 'Capable hands looking to settle and build.';
      } else if (socialGoodCount >= 2) {
        title = 'Kindred Settlers';
        subtitle = 'Warm-hearted newcomers bound for the valley.';
      } else {
        title = pick(['Guild Wayfarers', 'Valley Wayfarers']);
        subtitle = 'Clean settlers seeking honest work & shelter.';
      }
    } else if (darkCount === 1 || (darkTravelers < travelers.length && darkCount <= 2)) {
      kind = 'mixed';
      riskTag = 'Mixed Risk';
      if (count === 1) {
        title = 'Troubled Drifter';
        subtitle = 'One lone wanderer with a checkered past.';
      } else if (hasAspiring) {
        title = 'Motley Caravan';
        subtitle = `An aspiring ${hasAspiring} traveling with rough company.`;
      } else if (darkCount >= 2) {
        title = 'Shady Drifters';
        subtitle = 'Uneasy companions with more than one sharp edge.';
      } else {
        title = pick(['Rough-Edged Crew', 'Motley Caravan']);
        subtitle = 'Ordinary folk traveling beside a risky companion.';
      }
    } else {
      kind = 'volatile';
      riskTag = 'High Risk';
      title = (hasThiefTrait || darkCount >= 3) ? 'Desperate Outcasts' : 'Volatile Wanderers';
      subtitle = 'Trouble walks right up to the gate.';
    }

    // Organic risk-driven temptations / bribes
    let marksPayout = 0;
    let supplies = { rations: 1 + Math.floor(Math.random() * 2) };
    let supplyLabel = `${supplies.rations} Rations`;

    if (kind === 'clean') {
      const cleanPacks = [
        { supplies: { rations: 2 }, supplyLabel: '2 Rations' },
        { supplies: { rations: 2, wood: 3 }, supplyLabel: '2 Rations, 3 Wood' },
        { supplies: { rations: 2, herbs: 1 }, supplyLabel: '2 Rations, 1 Herb' }
      ];
      const cp = pick(cleanPacks);
      supplies = cp.supplies;
      supplyLabel = cp.supplyLabel;
    } else if (kind === 'mixed') {
      const offerBribe = (darkCount >= 2 || hasThiefTrait) && Math.random() < 0.30;
      if (offerBribe) {
        marksPayout = 8 + Math.floor(Math.random() * 8); // 8..15 Marks
        const mixedBribePacks = [
          { supplies: { rations: 3, smokedMeat: 2 }, supplyLabel: '3 Rations, 2 Smoked Meat' },
          { supplies: { rations: 3, curedLeather: 2 }, supplyLabel: '3 Rations, 2 Leather' },
          { supplies: { rations: 2, wood: 4 }, supplyLabel: '2 Rations, 4 Wood' }
        ];
        const mp = pick(mixedBribePacks);
        supplies = mp.supplies;
        supplyLabel = mp.supplyLabel;
        subtitle = `${subtitle} Offering a purse to look the other way.`;
      } else {
        const mixedPacks = [
          { supplies: { rations: 2, herbs: 1 }, supplyLabel: '2 Rations, 1 Herb' },
          { supplies: { rations: 3 }, supplyLabel: '3 Rations' },
          { supplies: { rations: 2, stone: 3 }, supplyLabel: '2 Rations, 3 Stone' }
        ];
        const mp = pick(mixedPacks);
        supplies = mp.supplies;
        supplyLabel = mp.supplyLabel;
      }
    } else {
      const bribeChance = darkCount >= 3 ? 0.90 : 0.80;
      if (Math.random() < bribeChance) {
        marksPayout = 14 + Math.floor(Math.random() * 17); // 14..30 Marks
        const contrabandPool = [
          { supplies: { smokedMeat: 4, rations: 4, wood: 4 }, supplyLabel: '4 Smoked Meat, 4 Rations, 4 Wood' },
          { supplies: { ingot: 2, rations: 4, curedLeather: 2 }, supplyLabel: '2 Ingots, 4 Rations, 2 Leather' },
          { supplies: { smokedFish: 4, rations: 3, stone: 5 }, supplyLabel: '4 Smoked Fish, 3 Rations, 5 Stone' }
        ];
        const cp = pick(contrabandPool);
        supplies = cp.supplies;
        supplyLabel = cp.supplyLabel;
        subtitle = `${subtitle} Offers immediate coin & contraband.`;
      } else {
        supplies = { rations: 2, wood: 2 };
        supplyLabel = '2 Rations, 2 Wood';
      }
    }

    return {
      id: `${kind}_${count}_${darkCount}`,
      kind,
      title,
      subtitle,
      riskTag,
      darkCount,
      marksPayout,
      supplies,
      supplyLabel,
      travelers
    };
  }

  createSpecialGuestBand(guestOrId, roster = null, scout = null) {
    const g = (typeof guestOrId === 'string')
      ? (Sim.SPECIAL_GUEST_MAP && Sim.SPECIAL_GUEST_MAP[guestOrId])
      : guestOrId;
    if (!g) return null;
    const isFem = g.isFemale ? 1 : 0;
    const lookBits = (Sim.Appearances && Sim.Appearances.rollLookBits)
      ? Sim.Appearances.rollLookBits(g.name, Math.random, isFem)
      : 0;
    const traveler = {
      name: g.name,
      isFemale: isFem,
      ageDays: 24,
      lookBits,
      color: '#eab308',
      isCommonfolk: false,
      preferredCalling: g.calling || 'Villager',
      aspiringGenius: g.aspiringGenius || '',
      traits: Array.isArray(g.traits) ? g.traits.slice() : [],
      maskedTraitIndex: -1,
      revealedBy: '',
      scoutName: '',
      isSpecialGuest: true,
      specialGuestId: g.id,
      bonusItems: g.bonusItems ? Object.assign({}, g.bonusItems) : null,
      gateBlurb: g.gateBlurb || '',
      signatureAbility: g.signatureAbility ? { id: g.signatureAbility.id, name: g.signatureAbility.name, desc: g.signatureAbility.desc } : null
    };
    const supplies = { rations: 2 };
    let supplyLabel = '2 Rations';
    if (g.bonusItems) {
      for (const bk in g.bonusItems) {
        if (bk !== 'tool') supplies[bk] = g.bonusItems[bk];
      }
      supplyLabel = g.bonusItems.tool ? `${g.bonusItems.tool.replace(/_/g, ' ')}, rations` : 'Special Kit';
    }
    return {
      id: `special_${g.id}`,
      kind: 'special_guest',
      isSpecialGuestBand: true,
      specialGuestId: g.id,
      title: `Special Guest: ${g.name}`,
      subtitle: g.gateBlurb || '',
      gateBlurb: g.gateBlurb || '',
      signatureAbility: g.signatureAbility ? { id: g.signatureAbility.id, name: g.signatureAbility.name, desc: g.signatureAbility.desc } : null,
      riskTag: 'Special Guest',
      darkCount: 0,
      marksPayout: 0,
      supplies,
      supplyLabel,
      travelers: [traveler]
    };
  }

  getSpecialGuestRollChance() {
    const d = this.day || 1;
    const base = d <= 24 ? 0.05 : (d <= 48 ? 0.10 : 0.15);
    const pity = Math.max(0, this.crossroadsWavesWithoutGuest | 0) * 0.025;
    return Math.min(0.25, base + pity);
  }

  checkSettledSpecialGuestCodexUnlocks(npcs = null, log = null) {
    if (this.isCustomSeed || !Sim.Meta || !Sim.Meta.unlockDiscoveredGuest) return 0;
    const roster = npcs || this._npcsRef || [];
    const curDay = this.day || 1;
    const emitLog = (typeof log === 'function') ? log : this.log;
    let unlocked = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || !n.isSpecialGuest || !n.specialGuestId) continue;
      if (!n.guestAdmittedByPlayer || n.guestCodexUnlocked) continue;
      if (curDay - (n.guestAdmittedDay || curDay) >= 3) {
        n.guestCodexUnlocked = true;
        Sim.Meta.unlockDiscoveredGuest(n.specialGuestId, { world: this, log: emitLog });
        unlocked++;
      }
    }
    return unlocked;
  }

  generateCrossroadsBands(npcs = null, scoutInfo = null) {
    const roster = npcs || this._npcsRef || [];
    const scout = scoutInfo || this.getCrossroadsScoutInfo(roster);
    const takenNames = [];
    const bandCount = Math.random() < 0.30 ? 2 : 3;
    const bands = [];
    for (let bi = 0; bi < bandCount; bi++) {
      bands.push(this._rollSingleCrossroadsBand(roster, takenNames, scout));
    }
    // v3.5.1: Long-run scaling (5%/10%/15%) + 2.5% pity bump (cap 25%) + early-abandon suppression (< D12)
    const earlyLocked = Boolean(this.suppressEarlyGuestRoll && (this.day || 1) < 12);
    if (!earlyLocked && bands.length > 0 && Sim.SpecialAbilities && Sim.SpecialAbilities.pickUnseenSpecialGuest) {
      const rollChance = this.getSpecialGuestRollChance();
      if (Math.random() < rollChance) {
        const guest = Sim.SpecialAbilities.pickUnseenSpecialGuest(this, roster);
        if (guest) {
          const sBand = this.createSpecialGuestBand(guest, roster, scout);
          if (sBand) {
            const repIdx = Math.floor(Math.random() * bands.length);
            bands[repIdx] = sBand;
            this.crossroadsWavesWithoutGuest = 0;
          } else {
            this.crossroadsWavesWithoutGuest = (this.crossroadsWavesWithoutGuest || 0) + 1;
          }
        } else {
          this.crossroadsWavesWithoutGuest = (this.crossroadsWavesWithoutGuest || 0) + 1;
        }
      } else {
        this.crossroadsWavesWithoutGuest = (this.crossroadsWavesWithoutGuest || 0) + 1;
      }
    }
    return bands;
  }

  isHeadlessCrossroadsEnv() {
    if (typeof document === 'undefined' || !document || typeof document.getElementById !== 'function') {
      return true;
    }
    if (this.crossroadsUiAttached === true) return false;
    const overlay = document.getElementById('crossroads-overlay');
    if (!overlay) return true;
    if (document.body && document.body.classList && document.body.classList.contains('in-main-menu')) {
      return true;
    }
    return false;
  }

  openCrossroadsEvent(npcs = null, log = null, opts = null) {
    const roster = npcs || this._npcsRef;
    if (!roster) return false;
    if (!this.crossroads) this.crossroads = this.createDefaultCrossroads();
    const cr = this.crossroads;
    const entry = this.pickCrossroadsEntryTile();
    const scout = this.getCrossroadsScoutInfo(roster);
    const bands = this.generateCrossroadsBands(roster, scout);

    let allExtreme = bands.length > 0;
    let totalWeight = 0;
    for (let bi = 0; bi < bands.length; bi++) {
      const b = bands[bi];
      const isVol = b.kind === 'volatile' || b.kind === 'desperate_outcast';
      if (!isVol || (b.darkCount || 0) < 3) allExtreme = false;
      totalWeight += (b.kind === 'clean' || b.kind === 'pure_boon') ? 3 : (isVol ? 1 : 2);
    }
    let autoChoiceIndex = 0;
    if (allExtreme && Math.random() < 0.25) {
      autoChoiceIndex = -1;
    } else if (totalWeight > 0) {
      let pickW = Math.random() * totalWeight;
      for (let bi = 0; bi < bands.length; bi++) {
        const b = bands[bi];
        const isVol = b.kind === 'volatile' || b.kind === 'desperate_outcast';
        pickW -= (b.kind === 'clean' || b.kind === 'pure_boon') ? 3 : (isVol ? 1 : 2);
        if (pickW <= 0) {
          autoChoiceIndex = bi;
          break;
        }
      }
    }

    cr.active = true;
    cr.eventId = (cr.eventId || 0) + 1;
    cr.openedDay = this.day;
    cr.openedTick = this.tickCount;
    cr.entryX = entry.x;
    cr.entryY = entry.y;
    cr.autoChoiceIndex = autoChoiceIndex;
    cr.totalSec = 20;
    cr.remainingSec = 20;
    cr.scoutedBy = scout.pierced ? scout.by : '';
    cr.scoutName = scout.pierced ? scout.scoutName : '';
    cr.bands = bands;
    if (this.stats) this.stats.crossroadsEvents = (this.stats.crossroadsEvents || 0) + 1;

    if (Sim.Logger) {
      Sim.Logger.record('MIGRATION', `Valley Gate Crossroads #${cr.eventId} opened at (${entry.x},${entry.y})`, {
        subtype: 'crossroads_opened',
        eventId: cr.eventId,
        entryPos: [entry.x, entry.y],
        scoutedBy: cr.scoutedBy,
        autoChoiceIndex
      }, this);
    }

    if (this.isHeadlessCrossroadsEnv() && !(opts && opts.keepOpen)) {
      this.resolveCrossroads(autoChoiceIndex, roster, log, true);
    }
    return true;
  }

  isCrossroadsSpawnTileValid(x, y) {
    if (!this.inBounds(x, y)) return false;
    const T = Sim.CONFIG.TILES;
    const tile = this.grid[y][x];
    if (!tile || !tile.type || !tile.type.walkable) return false;
    if (tile.type === T.WATER || tile.type === T.CLIFF) return false;
    if (tile.frontierLocked) return false;
    if (this.isTileUnlocked && !this.isTileUnlocked(x, y)) return false;
    if (tile.onFire) return false;
    if (typeof this.isTileWalkable === 'function' && !this.isTileWalkable(tile)) return false;
    return true;
  }

  findWalkableCrossroadsSpawnTile(entryX, entryY, roster = null, maxR = 6, takenCoords = null) {
    const searchOrigin = (ox, oy, radius) => {
      let fallbackX = -1;
      let fallbackY = -1;
      for (let r = 0; r <= radius; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const nx = ox + dx;
            const ny = oy + dy;
            if (!this.isCrossroadsSpawnTileValid(nx, ny)) continue;
            if (fallbackX < 0) {
              fallbackX = nx;
              fallbackY = ny;
            }
            let occupied = false;
            if (takenCoords) {
              for (let ti = 0; ti < takenCoords.length; ti += 2) {
                if (takenCoords[ti] === nx && takenCoords[ti + 1] === ny) {
                  occupied = true;
                  break;
                }
              }
            }
            if (!occupied && roster) {
              for (let ri = 0; ri < roster.length; ri++) {
                const n = roster[ri];
                if (n && n.alive && !n.isOffMap && n.x === nx && n.y === ny) {
                  occupied = true;
                  break;
                }
              }
            }
            if (!occupied) return { x: nx, y: ny };
          }
        }
      }
      return fallbackX >= 0 ? { x: fallbackX, y: fallbackY } : null;
    };
    const local = searchOrigin(entryX, entryY, maxR);
    if (local) return local;
    const ax = this.spawnAnchorX !== undefined ? this.spawnAnchorX : (this.w >> 1);
    const ay = this.spawnAnchorY !== undefined ? this.spawnAnchorY : (this.h >> 1);
    const anchor = searchOrigin(ax, ay, 12);
    if (anchor) return anchor;
    return { x: ax, y: ay };
  }

  resolveCrossroads(choiceIdx, npcs = null, log = null, isAuto = false) {
    const roster = npcs || this._npcsRef || this.npcs;
    if (roster && !this._npcsRef) this._npcsRef = roster;
    if (roster && !this.npcs) this.npcs = roster;
    if (!this.crossroads || !this.crossroads.active) return false;
    const cr = this.crossroads;
    const emitLog = log || this.log;
    const bands = Array.isArray(cr.bands) ? cr.bands : [];
    const entryX = cr.entryX >= 0 ? cr.entryX : (this.w >> 1);
    const entryY = cr.entryY >= 0 ? cr.entryY : (this.h >> 1);

    cr.nextWaveDay = this.day + 8 + Math.floor(Math.random() * 3);
    this._lastMigrationDay = this.day;
    this._lastCommonerMigrationDay = this.day;

    if (choiceIdx === -1 || choiceIdx < 0 || choiceIdx >= bands.length) {
      cr.active = false;
      cr.bands = [];
      cr.remainingSec = 0;
      cr.lastOutcome = 'barred';
      if (this.stats) this.stats.crossroadsBarred = (this.stats.crossroadsBarred || 0) + 1;
      if (Sim.Logger) {
        Sim.Logger.record('MIGRATION', `Valley Gate barred on Crossroads #${cr.eventId}; all bands turned away.`, {
          subtype: 'crossroads_barred',
          eventId: cr.eventId,
          entryPos: [entryX, entryY]
        }, this);
      }
      if (emitLog) {
        emitLog(`VALLEY GATE BARRED: The village turned away all waiting traveler bands at (${entryX},${entryY}).`, 'life', { pos: [entryX, entryY] });
      }
      return true;
    }

    const band = bands[choiceIdx];
    const T = Sim.CONFIG.TILES;
    const maxPopHard = (Sim.CONFIG.MAX_POP || 60) + 40;
    const spawned = [];
    const takenCoords = [];
    let travelers = Array.isArray(band.travelers) ? band.travelers : [];
    if (band && band.isSpecialGuestBand && travelers.length === 0 && band.specialGuestId) {
      const rebuilt = this.createSpecialGuestBand(band.specialGuestId, roster);
      if (rebuilt && Array.isArray(rebuilt.travelers) && rebuilt.travelers.length > 0) {
        travelers = rebuilt.travelers;
      }
    }
    for (let k = 0; k < travelers.length; k++) {
      const tr = travelers[k];
      const isSpecial = Boolean((tr && tr.isSpecialGuest) || (band && band.isSpecialGuestBand));
      if (!roster || (!isSpecial && roster.length >= maxPopHard)) break;
      let sx = entryX;
      let sy = entryY;
      let foundSpawn = false;
      if (k === 0) {
        const entryValid = this.isCrossroadsSpawnTileValid(entryX, entryY);
        if (entryValid) {
          if (!isSpecial) {
            foundSpawn = true;
          } else {
            let entryOccupied = false;
            for (let ri = 0; ri < roster.length; ri++) {
              const n = roster[ri];
              if (n && n.alive && !n.isOffMap && n.x === entryX && n.y === entryY) {
                entryOccupied = true;
                break;
              }
            }
            if (!entryOccupied) foundSpawn = true;
          }
        }
      } else {
        const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]];
        for (let d = 0; d < offsets.length; d++) {
          const nx = entryX + offsets[d][0];
          const ny = entryY + offsets[d][1];
          if (this.inBounds(nx, ny) && this.grid[ny][nx].type.walkable && this.grid[ny][nx].type !== T.WATER && this.grid[ny][nx].type !== T.CLIFF) {
            sx = nx;
            sy = ny;
            foundSpawn = true;
            break;
          }
        }
      }
      if (!foundSpawn) {
        const safe = this.findWalkableCrossroadsSpawnTile(entryX, entryY, roster, 6, takenCoords);
        if (safe) {
          sx = safe.x;
          sy = safe.y;
        }
      }
      takenCoords.push(sx, sy);
      const npc = new Sim.NPC(roster.length + 1, tr.name, sx, sy, {
        gen: 1,
        ageDays: tr.ageDays,
        birthDay: this.day,
        homeX: (this.spawnAnchorX !== undefined ? this.spawnAnchorX : (this.w >> 1)),
        homeY: (this.spawnAnchorY !== undefined ? this.spawnAnchorY : (this.h >> 1)),
        isFemale: tr.isFemale,
        lookBits: tr.lookBits,
        color: tr.color,
        isCommonfolk: isSpecial ? false : Boolean(tr.isCommonfolk),
        calling: (isSpecial || !tr.isCommonfolk) ? (tr.preferredCalling || 'Villager') : 'Villager',
        traits: Array.isArray(tr.traits) ? tr.traits : []
      });
      npc._world = this;
      npc._npcs = roster;
      npc.alive = true;
      npc.hunger = 82;
      npc.warmth = 82;
      npc.homePlanCooldown = 0;
      npc._migrantGraceUntil = this.tickCount + (Sim.CONFIG.TICKS_PER_DAY || 840) * 2;
      if (tr.aspiringGenius === 'Alchemist') npc.alchemistLessons = Math.max(npc.alchemistLessons || 0, 2);
      else if (tr.aspiringGenius === 'Blacksmith') npc.blacksmithLessons = Math.max(npc.blacksmithLessons || 0, 2);
      else if (tr.aspiringGenius === 'Cultivator') npc.cultivatorLessons = Math.max(npc.cultivatorLessons || 0, 2);
      if (!isSpecial && tr.isCommonfolk && this.getAssignedBoardingHall) {
        const assigned = this.getAssignedBoardingHall(npc, roster);
        if (assigned) {
          npc.lodgingEstateId = assigned.estateId;
          npc.homeRoomId = assigned.roomId;
          npc.houseX = assigned.stairsX;
          npc.houseY = assigned.stairsY;
        }
      }
      if (k === 0 && band.supplies && typeof band.supplies === 'object') {
        for (const sk in band.supplies) {
          if (npc.inventory[sk] !== undefined) {
            npc.inventory[sk] = (npc.inventory[sk] || 0) + (band.supplies[sk] | 0);
          }
        }
      } else {
        npc.inventory.berries = Math.max(npc.inventory.berries || 0, 2);
      }
      const specialId = tr.specialGuestId || (band && band.specialGuestId) || '';
      if (isSpecial && specialId) {
        npc.isCommonfolk = false;
        npc.isSpecialGuest = true;
        npc.specialGuestId = specialId;
        npc.incapacitatedUntil = 0;
        npc.calling = tr.preferredCalling || npc.calling || 'Villager';
        npc.callingLocked = true;
        this._activeGuestTick = -999;
        if (tr.bonusItems && typeof tr.bonusItems === 'object') {
          for (const bk in tr.bonusItems) {
            if (bk === 'tool') npc.tool = tr.bonusItems[bk];
            else if (npc.inventory && npc.inventory[bk] !== undefined) {
              npc.inventory[bk] = (npc.inventory[bk] || 0) + (tr.bonusItems[bk] | 0);
            }
          }
        }
        if (!this.seenSpecialGuests) this.seenSpecialGuests = Object.create(null);
        this.seenSpecialGuests[specialId] = true;
        // v3.5.1: Require player admission + 3 full days lived before unlocking blind Codex entry
        npc.guestAdmittedDay = this.day || 1;
        npc.guestAdmittedByPlayer = !isAuto;
        npc.guestCodexUnlocked = false;
        if (Sim.SpecialAbilities && Sim.SpecialAbilities.onGuestSpawned) {
          Sim.SpecialAbilities.onGuestSpawned(this, npc, roster, emitLog);
        }
      }
      if (npc.clampInventory) npc.clampInventory();
      npc.addJournal(this, `Entered the valley with the ${band.title} band at Crossroads #${cr.eventId}`);
      roster.push(npc);
      spawned.push(npc);
      if (this.crossroadsUiAttached && Sim.Meta) {
        if (npc.calling && Sim.Meta.discoverCalling) Sim.Meta.discoverCalling(npc.calling, { world: this, silent: true });
        if (Array.isArray(npc.traits) && Sim.Meta.discoverTrait) {
          for (let ti = 0; ti < npc.traits.length; ti++) Sim.Meta.discoverTrait(npc.traits[ti], { world: this, silent: true });
        }
      }
    }
    for (let i = 0; i < spawned.length; i++) {
      for (let j = i + 1; j < spawned.length; j++) {
        spawned[i].adjustTrust(spawned[j].id, 0.20);
        spawned[j].adjustTrust(spawned[i].id, 0.20);
      }
    }

    let grantedMarks = 0;
    if ((band.marksPayout || 0) > 0) {
      grantedMarks = this.awardCivicMarks(band.marksPayout, 'crossroads', false);
    }

    if (this.stats) {
      this.stats.migrants = (this.stats.migrants || 0) + spawned.length;
      this.stats.migrationWaves = (this.stats.migrationWaves || 0) + 1;
      this.stats.crossroadsAdmitted = (this.stats.crossroadsAdmitted || 0) + spawned.length;
    }
    this._estateResCacheTick = -999;

    const namesStr = spawned.map((s) => s.name).join(', ');
    const payoutNote = grantedMarks > 0 ? ` (+${grantedMarks} Civic Marks & ${band.supplyLabel})` : (band.supplyLabel ? ` (${band.supplyLabel})` : '');
    const autoNote = isAuto ? ' [Auto-Resolved]' : '';
    cr.active = false;
    cr.bands = [];
    cr.remainingSec = 0;
    cr.lastOutcome = band.id || band.kind;

    if (Sim.Logger) {
      Sim.Logger.record('MIGRATION', `Crossroads #${cr.eventId} admitted ${band.title}: ${namesStr}${payoutNote}${autoNote}`, {
        subtype: 'crossroads_admitted',
        eventId: cr.eventId,
        bandKind: band.kind,
        settlers: spawned.map((s) => s.name),
        settlerIds: spawned.map((s) => s.id),
        marksPayout: grantedMarks,
        isAuto,
        entryPos: [entryX, entryY]
      }, this);
    }
    if (emitLog) {
      emitLog(
        `VALLEY GATE CROSSROADS: Admitted ${band.title} (${namesStr})${payoutNote} at (${entryX},${entryY}).${autoNote}`,
        'life',
        { pos: [entryX, entryY], npcId: spawned[0] ? spawned[0].id : 0 }
      );
    }
    return true;
  }

  evaluateCrossroadsArrival(npcs = null, log = null) {
    if (this.surveyMode) return false;
    const roster = npcs || this._npcsRef;
    if (!roster) return false;
    if (!this.crossroads) this.crossroads = this.createDefaultCrossroads();
    const cr = this.crossroads;
    if (cr.active) return false;
    const pyr = this.getPopulationPyramid(roster);
    const maxCrossroadsPop = Sim.CONFIG.CROSSROADS_MAX_POP || 42;
    if (pyr.alive >= maxCrossroadsPop) return false;

    const dueRegular = this.day >= (cr.nextWaveDay || 4);
    const dueEmergency = this.day >= 6 && pyr.alive <= 8 && this.day >= (this._lastMigrationDay || -99) + 5;
    if (!dueRegular && !dueEmergency) return false;
    return this.openCrossroadsEvent(roster, log);
  }

  // v3.4.0: Low-Pop Traveling Commonfolk Caravan (4-6 settlers, <= 18 pop or < 35% MAX_POP, 25-30d cooldown, ~9%/day)
  canTriggerLowPopCaravan(npcs = null) {
    if (this.surveyMode) return false;
    if (this.crossroads && this.crossroads.active) return false;
    const roster = npcs || this._npcsRef;
    if (!roster) return false;
    const pyr = this.getPopulationPyramid(roster);
    const maxPop = Sim.CONFIG.MAX_POP || 60;
    const threshold = Math.min(18, Math.floor(maxPop * 0.35));
    if (pyr.alive > threshold) return false;
    return (this.day || 1) >= (this.lowPopCaravanNextDay || 0);
  }

  evaluateLowPopCaravan(npcs = null, log = null, forceOpen = false) {
    const roster = npcs || this._npcsRef;
    if (!this.canTriggerLowPopCaravan(roster)) return false;
    if (!forceOpen && Math.random() >= 0.09) return false;
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const count = 4 + Math.floor(Math.random() * 3); // 4..6 Commonfolk
    const mildPool = (Sim.CONFIG && Sim.CONFIG.COMMONFOLK_MILD_TRAITS) || ['stoic', 'caretaker', 'peacemaker', 'fleet_footed', 'gossip', 'glutton', 'ascetic', 'frostborn', 'smokemaster', 'festive'];
    const takenNames = [];
    const travelers = [];
    for (let i = 0; i < count; i++) {
      const traits = [];
      if (Math.random() < 0.32) traits.push('festive');
      else if (Math.random() < 0.75) traits.push(pick(mildPool));
      travelers.push(this._buildCrossroadsTraveler(roster, takenNames, {
        isCommonfolk: true,
        preferredCalling: 'Villager',
        aspiringGenius: '',
        traits,
        maskedTraitIndex: -1,
        revealedBy: '',
        scoutName: '',
        isFounderOrMigrant: false
      }));
    }
    const band = {
      id: `low_pop_caravan_${count}`,
      kind: 'clean',
      title: 'Traveling Commonfolk Caravan',
      subtitle: 'A large wagon train of honest hands arriving to revive a struggling valley.',
      riskTag: 'Clean',
      darkCount: 0,
      marksPayout: 0,
      supplies: { rations: 4, wood: 6, stone: 4 },
      supplyLabel: '4 Rations, 6 Wood, 4 Stone',
      travelers
    };
    if (!this.crossroads) this.crossroads = this.createDefaultCrossroads();
    const cr = this.crossroads;
    const entry = this.pickCrossroadsEntryTile();
    cr.active = true;
    cr.eventId = (cr.eventId || 0) + 1;
    cr.openedDay = this.day;
    cr.openedTick = this.tickCount;
    cr.entryX = entry.x;
    cr.entryY = entry.y;
    cr.autoChoiceIndex = 0;
    cr.totalSec = 20;
    cr.remainingSec = 20;
    cr.scoutedBy = '';
    cr.scoutName = '';
    cr.bands = [band];
    this.lowPopCaravanNextDay = (this.day || 1) + 25 + Math.floor(Math.random() * 6);
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (emitLog) {
      emitLog(`CARAVAN ARRIVES: A Traveling Commonfolk Caravan of ${count} settlers reached the Valley Gate at (${entry.x},${entry.y})!`, 'life', { pos: [entry.x, entry.y] });
    }
    if (Sim.Logger) {
      Sim.Logger.record('MIGRATION', `Low-pop Commonfolk caravan (${count} settlers) opened at (${entry.x},${entry.y})`, {
        subtype: 'low_pop_caravan',
        count,
        cooldownUntilDay: this.lowPopCaravanNextDay,
        entryPos: [entry.x, entry.y]
      }, this);
    }
    if (this.isHeadlessCrossroadsEnv() && !forceOpen) {
      this.resolveCrossroads(0, roster, log, true);
    }
    return true;
  }

  getPopulationPyramid(npcs = null) {
    const roster = npcs || this._npcsRef || [];
    let alive = 0;
    let mainCastAdults = 0;
    let commonfolkCount = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled) continue;
      alive++;
      if (n.isCommonfolk) {
        commonfolkCount++;
      } else if (!n.getStage || n.getStage() !== 'Child') {
        mainCastAdults++;
      }
    }
    return { alive, mainCastAdults, commonfolkCount };
  }

  // v3.5.1: Routine world-level Gravetender & Morgue Slab watchdog (zero-allocation flat loops)
  evaluateGravetenderWatchdog(npcs, log = null) {
    if (!npcs) return;
    const T = Sim.CONFIG.TILES;
    const emitLog = typeof log === 'function' ? log : this.log;

    // 1. Find primary active Gravetender
    let primaryGt = null;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned) continue;
      if (n.calling === 'Gravetender') {
        primaryGt = n;
        break;
      }
    }

    // 2. Morgue Slab routine guarantee & ownership reassignment
    const intactSlab = this.findAnyIntactMorgueSlab ? this.findAnyIntactMorgueSlab() : null;
    if (intactSlab) {
      this._morgueSlabNeeded = false;
      if (primaryGt && intactSlab.tile) {
        const ownerActive = Boolean(
          intactSlab.tile.morgueOwnerId > 0 &&
          this.isSpecialistPropOwnerActive &&
          this.isSpecialistPropOwnerActive(T.MORGUE_SLAB, intactSlab.tile.morgueOwnerId)
        );
        if (!ownerActive) {
          intactSlab.tile.morgueOwnerId = primaryGt.id;
          intactSlab.tile.morgueOwnerName = primaryGt.name;
          intactSlab.tile.orphanedSinceTick = 0;
        }
      }
    } else if (primaryGt) {
      this._morgueSlabNeeded = true;
      if (this.tickCount >= (primaryGt._morgueSlabWatchdogPingUntil || 0)) {
        primaryGt._morgueSlabRetryUntil = 0;
        primaryGt._morgueSlabWatchdogPingUntil = this.tickCount + 240;
      }
    } else {
      this._morgueSlabNeeded = false;
    }

    // 3. Stalled Morgue Slab corpse watchdog
    if (this._morgueSlabs && this._morgueSlabs.length > 0) {
      for (let i = 0; i < this._morgueSlabs.length; i++) {
        const sl = this._morgueSlabs[i];
        if (!sl || !this.inBounds(sl.x, sl.y)) continue;
        const t = this.grid[sl.y][sl.x];
        if (!t || t.type !== T.MORGUE_SLAB || !t.morgueBody) continue;
        const mb = t.morgueBody;
        if (!(mb.placedTick > 0)) mb.placedTick = this.tickCount;
        const slabAge = Math.max(0, this.tickCount - mb.placedTick);
        if (mb.stage === 'autopsying' && slabAge >= 700) {
          mb.stage = 'released_for_burial';
          mb.claimedById = 0;
          const linkedCs = (mb.caseId > 0 && this.getCorpseRecordByCaseId)
            ? this.getCorpseRecordByCaseId(mb.caseId)
            : (this.getCorpseRecordByName ? this.getCorpseRecordByName(mb.victimName) : null);
          if (linkedCs && linkedCs.custodyStage !== 'buried') linkedCs.custodyStage = 'released_for_burial';
          if (Sim.Logger) {
            Sim.Logger.record('GRAVETENDER_WATCHDOG', `Auto-released stalled autopsy for ${mb.victimName} on morgue slab`, {
              subtype: 'autopsy_timeout_released',
              victim: mb.victimName,
              pos: [sl.x, sl.y]
            }, this);
          }
        } else if (mb.stage === 'released_for_burial' && slabAge >= 1400) {
          let spot = (this.hasConsecratedCemetery && this.hasConsecratedCemetery() && this.findOpenCemeterySlot)
            ? this.findOpenCemeterySlot()
            : null;
          let mode = spot ? 'hallowed' : 'wayside';
          if (!spot) {
            for (let r = 1; r <= 12 && !spot; r++) {
              for (let dy = -r; dy <= r && !spot; dy++) {
                const gy = sl.y + dy;
                if (gy < 1 || gy >= this.h - 1) continue;
                for (let dx = -r; dx <= r; dx++) {
                  if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                  const gx = sl.x + dx;
                  if (gx < 1 || gx >= this.w - 1) continue;
                  const gt = this.grid[gy][gx];
                  if (!gt || gt.isIndoors || gt.onFire || gt.frontierLocked) continue;
                  if (this.isTileUnlocked && !this.isTileUnlocked(gx, gy)) continue;
                  if (gt.type === T.GRASS || gt.type === T.DIRT || gt.type === T.ASH) {
                    spot = { x: gx, y: gy };
                    break;
                  }
                }
              }
            }
          }
          if (spot && this.inBounds(spot.x, spot.y)) {
            this.setTile(spot.x, spot.y, T.MEMORIAL, null, primaryGt);
            const cTile = this.grid[spot.y][spot.x];
            cTile.memorialFor = mb.victimName;
            cTile.burialKind = mode;
            cTile.isConsecrated = (mode === 'hallowed');
            cTile.memorial = {
              deceasedId: mb.victimId || 0,
              name: mb.victimName,
              ageDays: mb.victimAge || 20,
              gen: mb.victimGen || 1,
              cause: mb.woundType || 'oldAge',
              day: this.day,
              erectedBy: primaryGt ? primaryGt.name : 'Illmanor Watch',
              burialKind: mode,
              isPariah: Boolean(mb.isPariah)
            };
          }
          if (this.honoredNames) this.honoredNames[mb.victimName] = true;
          const linkedCs = (mb.caseId > 0 && this.getCorpseRecordByCaseId)
            ? this.getCorpseRecordByCaseId(mb.caseId)
            : (this.getCorpseRecordByName ? this.getCorpseRecordByName(mb.victimName) : null);
          if (linkedCs) {
            linkedCs.custodyStage = 'buried';
            linkedCs.bodyRemoved = true;
            linkedCs.carrierId = 0;
          }
          const burCase = mb.caseId > 0 && this.getCaseById ? this.getCaseById(mb.caseId) : null;
          if (burCase) burCase.custodyStage = 'buried';
          if (this.markCorpseRemovedByName) this.markCorpseRemovedByName(mb.victimName);
          this.stats.memorials = (this.stats.memorials || 0) + 1;
          t.morgueBody = null;
          if (Sim.Logger) {
            Sim.Logger.record('GRAVETENDER_WATCHDOG', `Auto-interred stalled slab body for ${mb.victimName}`, {
              subtype: 'slab_body_timeout_interred',
              victim: mb.victimName,
              pos: spot ? [spot.x, spot.y] : [sl.x, sl.y]
            }, this);
          }
          if (emitLog && spot) {
            emitLog(`BURIAL: Stalled remains of ${mb.victimName} were laid to rest at (${spot.x},${spot.y}).`, 'life', { pos: [spot.x, spot.y] });
          }
        }
      }
    }

    // 4. All-NPC carried-corpse watchdog sweep
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !n.alive) continue;
      if (!n.carryingCorpse && n.carryingCorpseId > 0) {
        n.carryingCorpseId = 0;
        continue;
      }
      const cc = n.carryingCorpse;
      if (!cc) continue;
      if (!(cc.carriedSinceTick > 0)) cc.carriedSinceTick = this.tickCount;
      const carryAge = Math.max(0, this.tickCount - cc.carriedSinceTick);
      const linkedCs = (cc.caseId > 0 && this.getCorpseRecordByCaseId)
        ? this.getCorpseRecordByCaseId(cc.caseId)
        : (this.getCorpseRecordByName ? this.getCorpseRecordByName(cc.victimName) : null);
      if ((this.honoredNames && this.honoredNames[cc.victimName]) || (linkedCs && linkedCs.custodyStage === 'buried')) {
        if (n.setCarryingCorpse) n.setCarryingCorpse(null, this);
        else { n.carryingCorpse = null; n.carryingCorpseId = 0; }
        if (n.clearBurialTaskLock) n.clearBurialTaskLock('corpse');
        continue;
      }
      if (n.calling !== 'Gravetender' || n.isExiled || n.isImprisoned || n.isOffMap) {
        if (carryAge >= 900 && !n.isOffMap && !n.isExiled && !n.isImprisoned && n.performEmergencyCorpseBurial) {
          n.performEmergencyCorpseBurial(this, npcs, cc, emitLog, 'non_gt_carry_timeout');
        } else if (n.dropCarriedCorpse) {
          n.dropCarriedCorpse(this);
        }
        continue;
      }
      if (carryAge >= 1050) {
        cc._forceEmergencyBurial = true;
        if (carryAge >= 1350 && n.performEmergencyCorpseBurial) {
          n.performEmergencyCorpseBurial(this, npcs, cc, emitLog, 'world_carry_ceiling_watchdog');
        }
      }
    }

    // 5. Orphaned in_transit crime scene reconciliation
    if (this.crimeScenes && this.crimeScenes.length > 0) {
      for (let i = 0; i < this.crimeScenes.length; i++) {
        const cs = this.crimeScenes[i];
        if (!cs || cs.custodyStage === 'buried') continue;
        if (cs.custodyStage !== 'in_transit' && !(cs.carrierId > 0)) continue;
        const c = (cs.carrierId > 0 && cs.carrierId - 1 < npcs.length) ? npcs[cs.carrierId - 1] : null;
        const validCarrier = Boolean(
          c && c.alive && !c.isOffMap && !c.isExiled && !c.isImprisoned && c.carryingCorpse &&
          (c.carryingCorpse.victimName === cs.victimName || (cs.id > 0 && c.carryingCorpse.caseId === cs.id))
        );
        if (!validCarrier) {
          cs.carrierId = 0;
          cs.bodyRemoved = false;
          cs.custodyStage = 'awaiting_pickup';
          cs.claimedByGravetenderId = 0;
          if (this.inBounds(cs.x, cs.y) && (!this.isTileUnlocked || this.isTileUnlocked(cs.x, cs.y))) {
            this.grid[cs.y][cs.x].crimeScene = cs;
          }
          const lc = cs.id > 0 && this.getCaseById ? this.getCaseById(cs.id) : null;
          if (lc && lc.custodyStage !== 'buried') lc.custodyStage = 'awaiting_pickup';
        }
      }
    }
  }

  evaluateCivicCallingVacancies(npcs, log = null) {
    if (!npcs || npcs.length === 0) return null;
    const pyr = this.getPopulationPyramid ? this.getPopulationPyramid(npcs) : null;
    const counts = Object.create(null);
    const totalHolders = Object.create(null);
    let adultCount = 0;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isCondemned) continue;
      if (n.getStage && n.getStage() === 'Child') continue;
      const roleKey = n.geniusRole ? n.geniusRole : (n.calling || 'Villager');
      totalHolders[roleKey] = (totalHolders[roleKey] || 0) + 1;
      const inShortHold = Boolean(n.inPillory || (n.isImprisoned && n.jailShortDetention && !(n.remandCaseId > 0)));
      if (n.isImprisoned && !inShortHold) continue;
      adultCount++;
      counts[roleKey] = (counts[roleKey] || 0) + 1;
    }

    const isUnassigned = (n) => !n.calling || n.calling === 'Villager' || n.calling === 'None' || n.calling === 'Drifter';
    const isProtected = (n) => {
      if (n.geniusRole) return true;
      if (this.council && this.council.formed && this.council.reeveId === n.id) return true;
      const c = n.calling || '';
      if (c === 'Healer' && (counts['Healer'] || 0) <= 1) return true;
      if (c === 'Watchman' && (counts['Watchman'] || 0) <= 1) return true;
      if (c === 'Hunter' && (counts['Hunter'] || 0) <= 1) return true;
      if (c === 'Gravetender' && (counts['Gravetender'] || 0) <= 1) return true;
      if (c === 'Entertainer' && (counts['Entertainer'] || 0) <= 1) return true;
      if (c === 'Tavernkeep' && (counts['Tavernkeep'] || 0) <= 1) return true;
      if (c === 'Mason' && (counts['Mason'] || 0) <= 1) return true;
      if (c === 'Grove Tender' && (counts['Grove Tender'] || 0) <= 1) return true;
      return false;
    };

    const pickAndPromote = (targetRole, scoreFn, sayLine, journalLine, logLine, allowMultiple = false) => {
      if ((counts[targetRole] || 0) > 0 && targetRole !== 'Hunter' && !allowMultiple) return null;
      let best = null;
      let bestScore = -9999;
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n || !n.alive || n.isOffMap || n.isExiled || n.isCondemned || n.isImprisoned) continue;
        if (n.getStage && n.getStage() === 'Child') continue;
        if ((this.day || 1) < (n.civicDisqualifiedUntilDay || 0)) continue;
        if (this.tickCount < (n._callingRetentionUntil || 0)) continue;
        if (isProtected(n)) continue;
        const curRole = n.calling || 'Villager';
        if (curRole === targetRole) continue;
        let base = 0;
        if (!n.isCommonfolk && isUnassigned(n)) base = 70;
        else if (n.isCommonfolk) base = (pyr && pyr.mainCastAdults >= 16) ? 28 : 48;
        else if ((counts[curRole] || 0) >= 2) base = 35;
        else continue;
        const aff = scoreFn(n);
        if (aff <= -500) continue;
        const sc = base + aff;
        if (sc > bestScore) {
          bestScore = sc;
          best = n;
        }
      }
      if (!best) return null;
      const prevRole = best.calling || 'Villager';
      if (counts[prevRole] > 0) counts[prevRole]--;
      counts[targetRole] = (counts[targetRole] || 0) + 1;
      best.calling = targetRole;
      best.callingLocked = true;
      if (Sim.Meta && Sim.Meta.discoverCalling) Sim.Meta.discoverCalling(targetRole, { world: this });
      best._callingEvalTick = this.tickCount;
      best._callingRetentionUntil = this.tickCount + 2520;
      if (best.isCommonfolk && best.promoteFromCommonfolk) {
        best.promoteFromCommonfolk(this, `filled ${Sim.getCallingDisplayName ? Sim.getCallingDisplayName(targetRole) : targetRole} vacancy`, log, { keepCallingLock: true });
      }
      if (best.addJournal) best.addJournal(this, journalLine);
      if (best.say) best.say(sayLine, 'eureka', true);
      if (Sim.Logger) {
        Sim.Logger.record('CALLING', `${best.name} (${prevRole} -> ${targetRole}) filled civic vacancy [score=${bestScore.toFixed(1)}]`, {
          subtype: 'civic_vacancy_filled',
          npc: best.name,
          npcId: best.id,
          prevCalling: prevRole,
          calling: targetRole,
          score: +bestScore.toFixed(1)
        }, this);
      }
      const emitLog = (typeof log === 'function') ? log : this.log;
      if (emitLog) {
        emitLog(logLine(best, prevRole), 'life', { pos: [best.x, best.y], npcId: best.id });
      }
      return best;
    };

    let filledTavernkeep = null;
    if (this.tavern && this.tavernEstateId > 0 && (counts['Tavernkeep'] || 0) === 0 && (totalHolders['Tavernkeep'] || 0) === 0) {
      filledTavernkeep = pickAndPromote(
        'Tavernkeep',
        (n) => {
          let s = ((n.dna && n.dna.sociability) || 0.5) * 5;
          if (n.hasTrait) {
            if (n.hasTrait('glutton')) s += 15;
            if (n.hasTrait('smokemaster')) s += 15;
            if (n.hasTrait('gossip')) s += 15;
            if (n.hasTrait('peacemaker')) s += 15;
            if (n.hasTrait('ascetic')) s -= 20;
            if (n.hasTrait('recluse')) s -= 20;
          }
          return s;
        },
        'I will tend the Mead Hall kegs and keep our hearths lively!',
        'Took charge of the Mead Hall as Bartender',
        (b) => `BARTENDER APPOINTED: ${b.name} stepped up behind the bar at the Mead Hall!`
      );
    }

    let filledGravetender = null;
    if ((counts['Gravetender'] || 0) === 0 && adultCount >= 8) {
      filledGravetender = pickAndPromote(
        'Gravetender',
        (n) => {
          let s = (1 - ((n.dna && n.dna.sociability) || 0.5)) * 4 + ((n.dna && n.dna.caution) || 0.5) * 3;
          if (n.hasTrait) {
            if (n.hasTrait('stoic')) s += 18;
            if (n.hasTrait('ascetic')) s += 18;
            if (n.hasTrait('inquisitor')) s += 18;
            if (n.hasTrait('caretaker')) s += 18;
            if (n.hasTrait('cold_blooded')) s += 10;
            if (n.hasTrait('doomsayer')) s += 10;
            if (n.hasTrait('recluse')) s += 10;
            if (n.hasTrait('slothful')) s -= 15;
            if (n.hasTrait('coward')) s -= 15;
          }
          return s;
        },
        'Someone must honor the fallen and keep the graves tended.',
        'Assumed duty as the village Undertaker',
        (b) => `UNDERTAKER SUCCESSION: ${b.name} took up the spade as the village's new Undertaker.`
      );
    }

    let filledWatchman = null;
    if ((counts['Watchman'] || 0) === 0 && adultCount >= 6) {
      filledWatchman = pickAndPromote(
        'Watchman',
        (n) => {
          if (n.witnessedThefts && n.witnessedThefts > 0) return -999;
          if (n.hasTrait && (n.hasTrait('pacifist') || n.hasTrait('coward'))) return -999;
          let s = ((n.dna && n.dna.caution) || 0.5) * 5 + ((n.dna && n.dna.aggression) || 0.5) * 3;
          if (n.hasTrait) {
            if (n.hasTrait('inquisitor')) s += 20;
            if (n.hasTrait('loyal')) s += 16;
            if (n.hasTrait('stoic')) s += 14;
            if (n.hasTrait('paranoid')) s += 12;
            if (n.hasTrait('iron_hide')) s += 12;
            if (n.hasTrait('night_owl')) s += 10;
            if (n.hasTrait('brawler')) s += 8;
          }
          return s;
        },
        'Someone has to walk the beat and keep the peace!',
        'Took up the lantern as a village Guard',
        (b) => `GUARD APPOINTED: ${b.name} stepped up to keep the peace as a Guard!`
      );
    }

    let filledMason = null;
    const activeBuildJobs = (this.constructionJobs ? this.constructionJobs.length : 0) +
      (this.boardingHallProject ? 1 : 0) + (this.gaolProject ? 1 : 0) +
      (this.tavernProject ? 1 : 0) + (this.mootHallProject ? 1 : 0);
    const masonTarget = (adultCount >= 22 && activeBuildJobs >= 3)
      ? 3
      : ((adultCount >= 8 || activeBuildJobs >= 2) ? 2 : (activeBuildJobs >= 1 ? 1 : (adultCount >= 6 ? 1 : 0)));
    let masonTries = 0;
    while ((counts['Mason'] || 0) < masonTarget && masonTries < 3) {
      masonTries++;
      const promotedMason = pickAndPromote(
        'Mason',
        (n) => {
          let s = ((n.dna && n.dna.industriousness) || 0.5) * 6 + ((n.dna && n.dna.caution) || 0.5) * 2;
          if (n.hasTrait) {
            if (n.hasTrait('master_mason')) s += 22;
            if (n.hasTrait('workaholic')) s += 16;
            if (n.hasTrait('pathfinder')) s += 10;
            if (n.hasTrait('iron_hide')) s += 8;
            if (n.hasTrait('slothful')) s -= 20;
          }
          return s;
        },
        'Someone must keep our bridges, roads, and stonework standing strong!',
        'Stepped up as village Mason',
        (b) => `MASON APPOINTED: ${b.name} took up hammer and chisel as village Mason!`,
        true
      );
      if (!promotedMason) break;
      filledMason = filledMason || promotedMason;
    }

    // v2.8.0b: Backfill Grove Tender so berry groves do not collapse unchecked after the sitting tender dies
    let filledGroveTender = null;
    if ((counts['Grove Tender'] || 0) === 0 && adultCount >= 6) {
      filledGroveTender = pickAndPromote(
        'Grove Tender',
        (n) => {
          if (n.hasTrait && n.hasTrait('pyromaniac')) return -999;
          let s = ((n.dna && n.dna.empathy) || 0.5) * 10 + ((n.dna && n.dna.industriousness) || 0.5) * 8;
          if (n.hasTrait) {
            if (n.hasTrait('green_thumb')) s += 26;
            if (n.hasTrait('caretaker')) s += 16;
            if (n.hasTrait('pathfinder')) s += 12;
            if (n.hasTrait('peacemaker')) s += 10;
            if (n.hasTrait('ascetic')) s += 8;
            if (n.hasTrait('slothful')) s -= 15;
          }
          return s;
        },
        'The berry groves need tending—I will watch over the wilds.',
        'Took up spade and seed-satchel as Grove Tender',
        (b) => `GROVE TENDER APPOINTED: ${b.name} took up spade and seed-satchel to tend the valley's groves!`
      );
    }

    let filledHunter = null;
    const isWaterRich = Sim.isWaterRichMap ? Sim.isWaterRichMap(this) : false;
    const hunterTarget = Math.min(3, (adultCount >= 18 ? 2 : 1) + (isWaterRich ? 1 : 0));
    if (adultCount >= 6 && (counts['Hunter'] || 0) < hunterTarget) {
      filledHunter = pickAndPromote(
        'Hunter',
        (n) => {
          if (n.hasTrait && n.hasTrait('pacifist')) return -999;
          let s = (n.darkUrge || 0) * 20 + ((n.dna && n.dna.aggression) || 0.5) * 8;
          if (n.hasTrait) {
            if (n.hasTrait('bloodthirsty')) s += 28;
            if (n.hasTrait('poacher')) s += 22;
            if (n.hasTrait('cold_blooded')) s += 18;
            if (n.hasTrait('pathfinder')) s += 18;
            if (n.hasTrait('brawler')) s += 16;
            if (n.hasTrait('vengeful')) s += 14;
            if (n.hasTrait('fleet_footed')) s += 12;
            if (n.hasTrait('iron_hide')) s += 8;
            if (n.hasTrait('slothful')) s -= 15;
            if (n.hasTrait('coward')) s -= 400;
          }
          return s;
        },
        'The woods are full of game—I will take up the hunt.',
        'Took up the hunt as village Hunter',
        (b) => `HUNTER APPOINTED: ${b.name} took up blade and trail to hunt wild game for the valley!`
      );
    }

    let filledHealer = null;
    const entertainerTarget = adultCount >= 35 ? 2 : (adultCount >= 8 ? 1 : 0);
    if (entertainerTarget > 0 && (counts['Entertainer'] || 0) < entertainerTarget) {
      pickAndPromote(
        'Entertainer',
        (n) => {
          if (n.hasTrait && (n.hasTrait('recluse') || n.hasTrait('bloodthirsty'))) return -999;
          let s = ((n.dna && n.dna.sociability) || 0.5) * 10;
          if (n.hasTrait) {
            if (n.hasTrait('festive')) s += 30;
            if (n.hasTrait('silver_tongued')) s += 22;
            if (n.hasTrait('gossip')) s += 18;
            if (n.hasTrait('peacemaker')) s += 8;
            if (n.hasTrait('stoic')) s -= 15;
            if (n.hasTrait('coward')) s -= 10;
          }
          return s;
        },
        'This valley needs song, stories, and a proper laugh!',
        'Took up lute and ribbons as village Entertainer',
        (b) => `ENTERTAINER APPOINTED: ${b.name} stepped forward as the valley's Entertainer!`
      );
    }
    if ((counts['Healer'] || 0) === 0 && adultCount >= 6) {
      filledHealer = pickAndPromote(
        'Healer',
        (n) => {
          if (n.hasTrait && (n.hasTrait('bloodthirsty') || n.hasTrait('cold_blooded') || n.hasTrait('pyromaniac'))) return -999;
          let s = ((n.dna && n.dna.empathy) || 0.5) * 14 + ((n.dna && n.dna.caution) || 0.5) * 6;
          if (n.hasTrait) {
            if (n.hasTrait('caretaker')) s += 24;
            if (n.hasTrait('pacifist')) s += 18;
            if (n.hasTrait('ascetic')) s += 12;
            if (n.hasTrait('stoic')) s += 8;
            if (n.hasTrait('slothful')) s -= 15;
          }
          return s;
        },
        'Someone must tend the wounded and keep our herbs ready.',
        'Assumed duty as village Healer',
        (b) => `HEALER APPOINTED: ${b.name} stepped forward to tend the sick and wounded as village Healer!`
      );
    }

    return { tavernkeep: filledTavernkeep, gravetender: filledGravetender, watchman: filledWatchman, mason: filledMason, hunter: filledHunter, healer: filledHealer };
  }

  // v3.0.0: Deadlock-prevention rescue — if active blueprints exist and Mason count hits 0, promote best Commonfolk/Villager immediately.
  ensureMasonAvailable(npcs = null, log = null) {
    const roster = npcs || this._npcsRef || [];
    const activeBuildJobs = (this.constructionJobs ? this.constructionJobs.length : 0) +
      (this.boardingHallProject ? 1 : 0) + (this.gaolProject ? 1 : 0) +
      (this.tavernProject ? 1 : 0) + (this.mootHallProject ? 1 : 0);
    if (activeBuildJobs <= 0) return null;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.isCondemned) continue;
      if (n.getStage && n.getStage() === 'Child') continue;
      if (n.calling === 'Mason') return null;
    }
    let best = null;
    let bestScore = -9999;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (!n || !n.alive || n.isOffMap || n.isExiled || n.isImprisoned || n.isCondemned) continue;
      if (n.getStage && n.getStage() === 'Child') continue;
      if (n.geniusRole) continue;
      if ((this.day || 1) < (n.civicDisqualifiedUntilDay || 0)) continue;
      if (this.council && this.council.formed && this.council.reeveId === n.id) continue;
      const isCF = Boolean(n.isCommonfolk);
      const isPlain = !n.calling || n.calling === 'Villager' || n.calling === 'None';
      if (!isCF && !isPlain) continue;
      let sc = (isCF ? 30 : 25) + ((n.dna && n.dna.industriousness) || 0.5) * 8;
      if (n.hasTrait) {
        if (n.hasTrait('master_mason')) sc += 22;
        if (n.hasTrait('workaholic')) sc += 16;
        if (n.hasTrait('slothful')) sc -= 20;
      }
      if (sc > bestScore) { bestScore = sc; best = n; }
    }
    if (!best) return null;
    const prevRole = best.calling || 'Villager';
    best.calling = 'Mason';
    best.callingLocked = true;
    best._callingEvalTick = this.tickCount;
    best._callingRetentionUntil = this.tickCount + 2520;
    if (best.isCommonfolk && best.promoteFromCommonfolk) {
      best.promoteFromCommonfolk(this, 'filled urgent Mason vacancy', log, { keepCallingLock: true });
    }
    if (best.addJournal) best.addJournal(this, 'Promoted to Mason to build active village blueprints');
    if (best.say) best.say('No Mason left? Hand me the trowel—I will build it!', 'eureka', true);
    if (Sim.Logger) {
      Sim.Logger.record('CALLING', `${best.name} (${prevRole} -> Mason) auto-promoted to prevent blueprint deadlock [jobs=${activeBuildJobs}]`, {
        subtype: 'mason_emergency_promotion', npc: best.name, npcId: best.id, prevCalling: prevRole, activeBuildJobs
      }, this);
    }
    const emitLog = (typeof log === 'function') ? log : this.log;
    if (emitLog) {
      emitLog(`MASON APPOINTED: ${best.name} was auto-promoted to Mason to keep active blueprints moving!`, 'life', { npcId: best.id });
    }
    return best;
  }

  getSpecialistCoverage(npcs = null) {
    if (this._specCovTick === this.tickCount && this._specCov) return this._specCov;
    const cov = this._specCov || (this._specCov = {
      freeProvisioners: 0,
      freeNonMonopolyCultivators: 0,
      freeGroveTenders: 0,
      freeHunters: 0,
      freeMasons: 0,
      freeVillagers: 0,
      freeNonSleuthWatchmen: 0,
      freeGravetenders: 0,
      freeSleuths: 0,
      livingNonExiled: 0
    });
    cov.freeProvisioners = 0;
    cov.freeNonMonopolyCultivators = 0;
    cov.freeGroveTenders = 0;
    cov.freeHunters = 0;
    cov.freeMasons = 0;
    cov.freeVillagers = 0;
    cov.freeNonSleuthWatchmen = 0;
    cov.freeGravetenders = 0;
    cov.freeSleuths = 0;
    cov.livingNonExiled = 0;
    const roster = npcs || this._npcsRef || [];
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (!o || !o.alive || o.isOffMap || o.isExiled || o.isImprisoned || o.isCondemned) continue;
      cov.livingNonExiled++;
      if (o.getStage && o.getStage() === 'Child') continue;
      const fit = (o.hp === undefined || o.hp >= 35) &&
                  (o.warmth === undefined || o.warmth >= 28) &&
                  (o.hunger === undefined || o.hunger >= 20);
      const role = o.calling;
      if (role === 'Provisioner') cov.freeProvisioners++;
      else if (role === 'Grove Tender') cov.freeGroveTenders++;
      else if (role === 'Hunter' && fit) cov.freeHunters++;
      else if (role === 'Mason') cov.freeMasons++;
      else if (role === 'Villager') cov.freeVillagers++;
      else if (role === 'Gravetender' && fit) cov.freeGravetenders++;
      else if (role === 'Watchman' && o.geniusRole !== 'Sleuth' && fit) cov.freeNonSleuthWatchmen++;
      if (o.geniusRole === 'Sleuth' && fit) cov.freeSleuths++;
      if (o.geniusRole === 'Cultivator' && (!o.isBornCorruptGenius || !o.isBornCorruptGenius())) {
        cov.freeNonMonopolyCultivators++;
      }
    }
    this._specCovTick = this.tickCount;
    return cov;
  }

  resetIntentTrace(npcId, tick) {
    this._intentTraceNpcId = npcId | 0;
    this._intentTraceTick = tick | 0;
    this._intentTraceCount = 0;
    const arr = this._intentTrace;
    for (let i = 0; i < arr.length; i++) {
      arr[i].label = '';
      arr[i].score = 0;
      arr[i].status = '';
      arr[i].reason = '';
    }
  }

  pushIntentTrace(label, score, status, reason) {
    const arr = this._intentTrace;
    const maxLen = arr.length;
    const s = score | 0;
    if (this._intentTraceCount < maxLen) {
      const slot = arr[this._intentTraceCount++];
      slot.label = label;
      slot.score = s;
      slot.status = status;
      slot.reason = reason;
      return;
    }
    let replaceIdx = -1;
    let lowestScore = 999999;
    for (let i = 0; i < maxLen; i++) {
      if (arr[i].status === 'selected') continue;
      if (arr[i].score < lowestScore) {
        lowestScore = arr[i].score;
        replaceIdx = i;
      }
    }
    if (replaceIdx >= 0 && (status === 'selected' || s > lowestScore)) {
      const slot = arr[replaceIdx];
      slot.label = label;
      slot.score = s;
      slot.status = status;
      slot.reason = reason;
    }
  }

  // v2.3.0: Opt-in Meta Unlock perks applied strictly at new-world setup (zero RNG/state impact when OFF)
  applyMetaPerks(activePerks, npcs = null) {
    if (!activePerks || typeof activePerks !== 'object') return false;
    const useTreasury = Boolean(activePerks.civic_treasury);
    const useFrontier = Boolean(activePerks.frontier_grounds);
    const useArtisan = Boolean(activePerks.seasoned_founders);
    const useDrama = Boolean(activePerks.high_drama_seed);
    if (!useTreasury && !useFrontier && !useArtisan && !useDrama) return false;

    if (useTreasury) {
      this.civicMarks = (this.civicMarks || 45) + 25;
    }
    if (useFrontier) {
      this.frontierGroundsVoucher = 1;
    }
    if (Array.isArray(npcs) && npcs.length > 0) {
      const cap = Math.min(12, npcs.length);
      if (useArtisan) {
        let picked = null;
        for (let i = 0; i < cap; i++) {
          const n = npcs[i];
          if (!n || !n.alive || n.isCommonfolk) continue;
          if (!n.hasDarkTrait || !n.hasDarkTrait()) { picked = n; break; }
        }
        if (!picked) picked = npcs[0];
        if (picked && picked.dna) {
          picked.dna.craft = Math.max(picked.dna.craft || 0, 0.92);
          picked.dna.diligence = Math.max(picked.dna.diligence || 0, 0.86);
          if (picked.addTrait && !picked.hasTrait('master_mason') && !picked.hasTrait('smokemaster')) {
            if (!picked.addTrait('master_mason', this, null)) {
              picked.addTrait('smokemaster', this, null);
            }
          }
        }
      }
      if (useDrama) {
        const darkPool = ['pyromaniac', 'covetous', 'homewrecker', 'poacher', 'cold_blooded', 'bloodthirsty'];
        let granted = false;
        for (let i = cap - 1; i >= 0 && !granted; i--) {
          const n = npcs[i];
          if (!n || !n.alive || n.isCommonfolk || (n.hasDarkTrait && n.hasDarkTrait()) || (n.hasTrait && n.hasTrait('pacifist'))) continue;
          for (let di = 0; di < darkPool.length; di++) {
            if (n.addTrait && n.addTrait(darkPool[di], this, null)) {
              granted = true;
              break;
            }
          }
        }
      }
    }
    return true;
  }

  // v2.4.2: Optional High-Drama starting vibe (strictly opt-in; zero RNG/state impact when 'standard')
  applyStartingVibe(vibe, npcs = null) {
    if (vibe !== 'high_drama' || !Array.isArray(npcs) || npcs.length === 0) return false;
    this.startingVibe = 'high_drama';
    const cap = Math.min(12, npcs.length);
    const darkPool = ['pyromaniac', 'covetous', 'homewrecker', 'poacher', 'cold_blooded', 'bloodthirsty'];
    const darkCandidates = [];
    let hasTurfBuilder = false;
    const tbCandidates = [];

    for (let i = 0; i < cap; i++) {
      const n = npcs[i];
      if (!n || !n.alive || n.isCommonfolk) continue;
      if (n.hasTrait && n.hasTrait('turf_builder')) hasTurfBuilder = true;
      else tbCandidates.push(n);
      if ((!n.hasDarkTrait || !n.hasDarkTrait()) && (!n.hasTrait || !n.hasTrait('pacifist'))) {
        darkCandidates.push(n);
      }
    }

    let applied = false;
    if (darkCandidates.length > 0) {
      const target = darkCandidates[Math.floor(Math.random() * darkCandidates.length) % darkCandidates.length];
      const startIdx = Math.floor(Math.random() * darkPool.length) % darkPool.length;
      for (let oi = 0; oi < darkPool.length; oi++) {
        const traitId = darkPool[(startIdx + oi) % darkPool.length];
        if (target && target.addTrait && target.addTrait(traitId, this, null)) {
          applied = true;
          break;
        }
      }
    }
    if (!hasTurfBuilder && tbCandidates.length > 0) {
      const tbTarget = tbCandidates[Math.floor(Math.random() * tbCandidates.length) % tbCandidates.length];
      if (tbTarget && tbTarget.addTrait && tbTarget.addTrait('turf_builder', this, null)) {
        applied = true;
      }
    }
    return applied || hasTurfBuilder;
  }

  sortIntentTrace() {
    const arr = this._intentTrace;
    const n = this._intentTraceCount;
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const ai = arr[i];
        const aj = arr[j];
        const swap = (aj.status === 'selected' && ai.status !== 'selected') ||
                     (ai.status !== 'selected' && aj.status !== 'selected' && aj.score > ai.score);
        if (swap) {
          const tl = ai.label, ts = ai.score, tst = ai.status, tr = ai.reason;
          ai.label = aj.label; ai.score = aj.score; ai.status = aj.status; ai.reason = aj.reason;
          aj.label = tl; aj.score = ts; aj.status = tst; aj.reason = tr;
        }
      }
    }
  }
};

// v2.4.2: Opt-in deterministic seed helpers (NEVER alter Math.random when seed is blank/omitted)
Sim.hashSeedString = function hashSeedString(seed) {
  const str = String(seed == null ? '' : seed).trim();
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
};

Sim.makeMulberry32 = function makeMulberry32(seedInt) {
  let a = seedInt >>> 0;
  return function mulberry32() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

Sim.withSeededRandom = function withSeededRandom(seed, fn) {
  const s = (seed === null || seed === undefined) ? '' : String(seed).trim();
  if (!s) return fn();
  const prevRandom = Math.random;
  Math.random = Sim.makeMulberry32(Sim.hashSeedString(s));
  try {
    return fn();
  } finally {
    Math.random = prevRandom;
  }
};

Sim.createSeededValley = function createSeededValley(opts = null) {
  const cfg = Sim.CONFIG || {};
  const mapArchetype = (opts && typeof opts.mapArchetype === 'string' && opts.mapArchetype) ? opts.mapArchetype : 'random';
  const seed = (opts && opts.seed != null) ? String(opts.seed).trim() : '';
  const vibe = (opts && opts.vibe === 'high_drama') ? 'high_drama' : 'standard';
  const activePerks = (opts && opts.activePerks && typeof opts.activePerks === 'object') ? opts.activePerks : null;
  const logCallback = (opts && typeof opts.logCallback === 'function') ? opts.logCallback : null;

  return Sim.withSeededRandom(seed, () => {
    const world = new Sim.World(logCallback, { mapArchetype, seed, vibe });
    const npcs = [];
    world._npcsRef = npcs;

    let spawned = 0;
    let sumSpawnX = 0;
    let sumSpawnY = 0;
    const mainCastCount = cfg.MAIN_CAST_INITIAL || 12;
    const targetInitial = cfg.INITIAL_NPCS || 26;
    const spawnSpots = world.pickFoundingSpawnTiles ? world.pickFoundingSpawnTiles(targetInitial) : [];
    for (let si = 0; si < spawnSpots.length && spawned < targetInitial; si++) {
      const sp = spawnSpots[si];
      const wantGender = (spawned % 2 === 0) ? 'F' : 'M';
      const pickedName = Sim.pickUniqueName
        ? Sim.pickUniqueName(npcs, world, { isFounderOrMigrant: true, gender: wantGender })
        : (cfg.NAMES ? cfg.NAMES[spawned % cfg.NAMES.length] : `Villager${spawned + 1}`);
      const isFemale = (Sim.Appearances && Sim.Appearances.getGenderForName)
        ? (Sim.Appearances.getGenderForName(pickedName) === 'F' ? 1 : 0)
        : (wantGender === 'F' ? 1 : 0);
      const isCommonfolk = spawned >= mainCastCount;
      npcs.push(new Sim.NPC(spawned + 1, pickedName, sp.x, sp.y, isCommonfolk ? { isCommonfolk: true, isFemale } : { isFemale }));
      sumSpawnX += sp.x;
      sumSpawnY += sp.y;
      spawned++;
    }
    if (spawned > 0 && world.seedInitialAcquaintanceJitter) {
      world.seedInitialAcquaintanceJitter(npcs);
    }
    const mainLen = Math.min(mainCastCount, npcs.length);
    if (Sim.balanceMainCastFounders) {
      Sim.balanceMainCastFounders(world, npcs, mainLen);
    } else {
      for (let i = 0; i < mainLen; i++) npcs[i].refreshCalling(world, npcs, false);
    }
    if (Sim.ensureStartingFestiveCommonfolk) {
      Sim.ensureStartingFestiveCommonfolk(npcs);
    }
    if (vibe === 'high_drama' && world.applyStartingVibe) {
      world.applyStartingVibe(vibe, npcs);
    }
    if (activePerks && world.applyMetaPerks) {
      world.applyMetaPerks(activePerks, npcs);
    }
    return { world, npcs, sumSpawnX, sumSpawnY, mainLen, spawned };
  });
};
