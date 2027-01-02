// src/save.js — Lossless Deterministic Save/Load, IndexedDB Slots & Portable .json Export/Import
window.Sim = window.Sim || {};

(() => {
  const DB_NAME = 'emergent_sim_saves_v1';
  const DB_VERSION = 1;
  const STORE_NAME = 'slots';
  const SAVE_FORMAT = 'emergent-sim-save';
  const SCHEMA_VERSION = 1;
  const LATEST_META_KEY = 'illmanor_latest_save_meta_v1';

  let _tileByIdCache = null;

  function getTileById() {
    if (_tileByIdCache) return _tileByIdCache;
    const lut = new Array(128);
    const tiles = Sim.CONFIG && Sim.CONFIG.TILES;
    if (tiles) {
      for (const key in tiles) {
        const td = tiles[key];
        if (td && typeof td.id === 'number' && td.id >= 0 && td.id < lut.length) {
          lut[td.id] = td;
        }
      }
    }
    _tileByIdCache = lut;
    return lut;
  }

  function encodeTypedArray(ta) {
    if (!ta) return '';
    const u8 = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength);
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
    }
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + chunk)));
    }
    return btoa(bin);
  }

  function decodeTypedArray(b64, TypedArrayCtor) {
    if (!b64 || typeof b64 !== 'string') return null;
    let bytes;
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      const buf = Buffer.from(b64, 'base64');
      bytes = new Uint8Array(buf.byteLength);
      bytes.set(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
    } else {
      const bin = atob(b64);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    }
    return new TypedArrayCtor(bytes.buffer);
  }

  function cloneJsonSafe(val) {
    if (val === null || val === undefined) return val;
    const t = typeof val;
    if (t === 'number' || t === 'string' || t === 'boolean') return val;
    if (Array.isArray(val)) {
      const out = new Array(val.length);
      for (let i = 0; i < val.length; i++) out[i] = cloneJsonSafe(val[i]);
      return out;
    }
    if (t === 'object') {
      const out = {};
      for (const k in val) {
        if (k === '_domEl' || k === '_world' || k === '_npcs' || k === '_npcsRef') continue;
        const v = val[k];
        if (typeof v === 'function') continue;
        out[k] = cloneJsonSafe(v);
      }
      return out;
    }
    return undefined;
  }

  const WORLD_TYPED_ARRAYS = [
    ['riverY', Int16Array],
    ['snowGrid', Float32Array],
    ['heatDelta', Float32Array],
    ['porchLanternGrid', Uint8Array],
    ['trafficGrid', Uint16Array],
    ['roadGrid', Uint8Array],
    ['roadBuiltDayGrid', Uint16Array],
    ['cemeteryGrid', Uint8Array],
    ['crimeHeatGrid', Float32Array],
    ['lightGrid', Uint8Array],
    ['funAuraGrid', Uint8Array],
    ['roomGrid', Int16Array],
    ['structureEstateGrid', Int16Array],
    ['ruinEstateGrid', Int16Array],
    ['lotEstateGrid', Int16Array],
    ['lotContestedGrid', Uint8Array],
    ['zoneGrid', Uint8Array],
    ['clearGrid', Uint8Array],
    ['ambientClutterGrid', Uint8Array],
    ['fireSmolderGrid', Uint16Array],
    ['fireDampGrid', Uint16Array]
  ];

  const WORLD_SCALARS = [
    'w', 'h', 'mapArchetype', 'worldSeed', 'startingVibe', 'spawnAnchorX', 'spawnAnchorY', 'tickCount', 'day', 'year', 'season', 'seasonProgress', 'snowCover',
    'hour', 'ambientTemp', 'weather', 'weatherTimer', 'windAngle', 'windSpeed',
    'nextCaseId', 'nextBlazeId', '_droughtFireCooldown', '_lastTribunalTick',
    'hasPendingThiefTribunal', '_lastMigrationDay', '_lastCommonerMigrationDay',
    '_nextEstateId', 'gaolEstateId', 'mootEstateId', '_nextVoteSessionId', 'tavernEstateId', 'tavernCharterPassed',
    'tavernCharterCooldownUntilDay', 'tavernAle', 'tavernAleCap', 'cairnBlockedAnnexCount',
    '_lastBlacksmithEurekaDay', '_lastAlchemistEurekaDay', '_lastWildEurekaDay',
    '_nextPaddockId', '_nextWildlifeId', '_wildlifeRespawnCd', '_nextShoalId', '_waterTileCount', 'nextClanId',
    '_survivedWinterCount', '_nextChronicleId', 'exileAlertTimer', 'exileAlertTargetId',
    'exileAlertX', 'exileAlertY', 'watchDispatchKind', 'watchDispatchTargetId',
    'watchDispatchCaseId', 'watchDispatchX', 'watchDispatchY', 'watchDispatchUntil',
    'watchDispatchReporterId', '_reinterringCairn', 'nextSocietyId',
    '_syndicateExileTruceUntil', '_syndicateReformCdUntilDay', '_cultReformCdUntilDay',
    '_storyMarkerHead',
    'civicMarks', 'frontierGroundsVoucher', '_dailyCraftMarks', '_dailyCraftMarksDay',
    '_nextPlayerPropId', '_nextArenaBoutId', '_nextArenaBoutTick', '_nextSeasonalDecorId', '_nextLaundryLineId', '_nextIntersectionAnchorId',
    'yearFestivalMask', 'festivalMaskYear', '_clanFoundCooldownUntilDay', '_nextMarriageTick', '_nextBetrothalTick',
    '_nextAbandonedSiteId',
    'zoningOrdinanceActive', 'zoningOrdinanceCooldownUntilDay', 'surveyMode',
    'mootQuenchFlasks',
    'smiteCooldownUntil', 'darkSmiteCooldownUntil', 'coinTossCooldownUntil', '_nextDroppedCoinId', '_activeDroppedCoinCount',
    '_nextIndustrialWorkshopId', 'frontierPurchasedCount', '_nextConstructionJobId', '_nextHunterComplaintId',
    'lowPopCaravanNextDay', 'unlockedBowlingProp', '_nextPetId', 'lightningProsthetics',
    'isCustomSeed', 'suppressEarlyGuestRoll', 'crossroadsWavesWithoutGuest'
  ];

  const WORLD_STRUCTS = [
    'crimeScenes', 'activeCases', 'recentClosedCases', 'recentAutopsies', 'activeBlazes',
    '_estateFireAlertTick', 'estateHistory', 'abandonedSites', 'civicSiteCooldowns', 'constructionJobs', 'gaol', 'gaolProject', 'mootHall', 'mootHallProject',
    'guildhall', 'guildhallProject', 'guildhallEstateId',
    'townMootPoint', 'activeVoteSession', 'lastMootSummary', 'activeTribunalHearing',
    'tavern', 'tavernProject',
    'lastTavernVote', 'boardingHalls', 'boardingHallProject', 'cemetery', 'lastCemeteryVote',
    '_activeCairns', 'alchemyFormulas', 'activeFuneral', 'pendingPariahBurials', 'council',
    '_lastAlertedExileTick', 'feudPairs', 'brawlTruceUntil', '_announcedManors', 'paddocks',
    'wildlife', 'fishShoals', 'clans', '_knowledgeLostEstates', 'recentDeathsByName', 'pinnedIds',
    '_pinColorSlot', 'stats', 'societies', 'storyMarkers',
    'playerProps', 'arenas', 'activeArenaBout', 'tomatoThrows', 'seasonalDecor', 'laundryLines', 'intersectionAnchors', 'marketDay', 'crossroads',
    'lastZoningVote',
    'smiteStrikes', 'scorchMarks', 'droppedCoins', 'bushShakeCooldowns', 'playerDecrees',
    'industrialWorkshops', 'frontierChunks', 'civicMarksBreakdown', 'civicPetition', 'completedMilestones', 'establishedInstitutions',
    'hunterComplaints',
    'sectorManagers', 'sectorUnlocked', 'directives', 'sectorCaucuses',
    'seenSpecialGuests', 'pets', 'webTraps', 'relicHoles', '_awakenedDisciplines'
  ];

  function extractTileExtras(t) {
    let e = null;
    const put = (k, v) => { if (!e) e = {}; e[k] = v; };
    if (t.onFire) put('onFire', true);
    if (t.blazeId) put('blazeId', t.blazeId);
    if (t.lastBlazeId) put('lastBlazeId', t.lastBlazeId);
    if (t.lastBlazeTick !== undefined && t.lastBlazeTick !== -99) put('lastBlazeTick', t.lastBlazeTick);
    if (t.berries) put('berries', t.berries);
    if (t.regrowTimer) put('regrowTimer', t.regrowTimer);
    if (t.isIndoors) put('isIndoors', true);
    if (t.roomId) put('roomId', t.roomId);
    if (t.doorRoomId) put('doorRoomId', t.doorRoomId);
    if (t.doorRoomIdB) put('doorRoomIdB', t.doorRoomIdB);
    if (t.bedOwnerId) put('bedOwnerId', t.bedOwnerId);
    if (t.bedOrient) put('bedOrient', t.bedOrient);
    if (t.builderId) put('builderId', t.builderId);
    if (t.builderName) put('builderName', t.builderName);
    if (t.lampLit) put('lampLit', true);
    if (t.lampOutReason) put('lampOutReason', t.lampOutReason);
    if (t.lampEstateId) put('lampEstateId', t.lampEstateId);
    if (t.isCivicLamp) put('isCivicLamp', true);
    if (t.lampSnuffedUntil) put('lampSnuffedUntil', t.lampSnuffedUntil);
    if (t.lampSnuffedById) put('lampSnuffedById', t.lampSnuffedById);
    if (t.lampSnuffedTick !== undefined && t.lampSnuffedTick !== -999) put('lampSnuffedTick', t.lampSnuffedTick);
    if (t.porchBuilderId) put('porchBuilderId', t.porchBuilderId);
    if (t.porchBuilderName) put('porchBuilderName', t.porchBuilderName);
    if (t.traffic) put('traffic', t.traffic);
    if (t.isRoadDirt) put('isRoadDirt', true);
    if (t.orphanedTicks) put('orphanedTicks', t.orphanedTicks);
    if (t.hadTreeStump) put('hadTreeStump', true);
    if (t.crimeScene) put('crimeScene', cloneJsonSafe(t.crimeScene));
    if (t.memorialFor) put('memorialFor', t.memorialFor);
    if (t.memorial) put('memorial', cloneJsonSafe(t.memorial));
    if (t.burialKind) put('burialKind', t.burialKind);
    if (t.isConsecrated) put('isConsecrated', true);
    if (t.homesteadEstateId) put('homesteadEstateId', t.homesteadEstateId);
    if (t._blockedExpansion) put('_blockedExpansion', true);
    if (t.cropStage) put('cropStage', t.cropStage);
    if (t.cropEstateId) put('cropEstateId', t.cropEstateId);
    if (t.lastGrazedTick !== undefined && t.lastGrazedTick > -9999) put('lastGrazedTick', t.lastGrazedTick);
    if (t.lastGrazedByAnimalId) put('lastGrazedByAnimalId', t.lastGrazedByAnimalId);
    if (t.lastGrazedKind) put('lastGrazedKind', t.lastGrazedKind);
    if (t.lastGrazedComplainedTick !== undefined && t.lastGrazedComplainedTick > -9999) put('lastGrazedComplainedTick', t.lastGrazedComplainedTick);
    if (t.cultivatorId) put('cultivatorId', t.cultivatorId);
    if (t.cultivatorName) put('cultivatorName', t.cultivatorName);
    if (t.plotId) put('plotId', t.plotId);
    if (t.plotMinX) put('plotMinX', t.plotMinX);
    if (t.plotMinY) put('plotMinY', t.plotMinY);
    if (t.plotMaxX) put('plotMaxX', t.plotMaxX);
    if (t.plotMaxY) put('plotMaxY', t.plotMaxY);
    if (t.untendedTicks) put('untendedTicks', t.untendedTicks);
    if (t.ledgerDiscipline) put('ledgerDiscipline', t.ledgerDiscipline);
    if (t.ledgerAuthorId) put('ledgerAuthorId', t.ledgerAuthorId);
    if (t.ledgerAuthorName) put('ledgerAuthorName', t.ledgerAuthorName);
    if (t.ledgerEstateId) put('ledgerEstateId', t.ledgerEstateId);
    if (t.charges) put('charges', t.charges);
    if (t.alchemyOwnerId) put('alchemyOwnerId', t.alchemyOwnerId);
    if (t.alchemyOwnerName) put('alchemyOwnerName', t.alchemyOwnerName);
    if (t.alchemyEstateId) put('alchemyEstateId', t.alchemyEstateId);
    if (t.morgueOwnerId) put('morgueOwnerId', t.morgueOwnerId);
    if (t.morgueOwnerName) put('morgueOwnerName', t.morgueOwnerName);
    if (t.isCivicOutdoorSlab) put('isCivicOutdoorSlab', true);
    if (t.morgueBody) put('morgueBody', cloneJsonSafe(t.morgueBody));
    if (t.guildSector) put('guildSector', t.guildSector);
    if (t.forgeOwnerId) put('forgeOwnerId', t.forgeOwnerId);
    if (t.forgeOwnerName) put('forgeOwnerName', t.forgeOwnerName);
    if (t.forgeEstateId) put('forgeEstateId', t.forgeEstateId);
    if (t.orphanedSinceTick) put('orphanedSinceTick', t.orphanedSinceTick);
    if (t.societyId) put('societyId', t.societyId);
    if (t.storage) put('storage', cloneJsonSafe(t.storage));
    if (t.armory) put('armory', cloneJsonSafe(t.armory));
    if (t.forgeStock) put('forgeStock', cloneJsonSafe(t.forgeStock));
    if (t.apothecary) put('apothecary', cloneJsonSafe(t.apothecary));
    if (t.alembicStock) put('alembicStock', cloneJsonSafe(t.alembicStock));
    if (t.alchemyStats) put('alchemyStats', cloneJsonSafe(t.alchemyStats));
    if (t.fishTrap) put('fishTrap', cloneJsonSafe(t.fishTrap));
    if (t.pierCatches) put('pierCatches', t.pierCatches);
    if (t.builtDay) put('builtDay', t.builtDay);
    if (t.playerPropId) put('playerPropId', t.playerPropId);
    if (t.playerPropKind) put('playerPropKind', t.playerPropKind);
    if (t.isArcheryLane) put('isArcheryLane', true);
    if (t.isStageRight) put('isStageRight', true);
    if (t.arenaId) put('arenaId', t.arenaId);
    if (t.arenaLocalX) put('arenaLocalX', t.arenaLocalX);
    if (t.arenaLocalY) put('arenaLocalY', t.arenaLocalY);
    if (t.industrialWorkshopId) put('industrialWorkshopId', t.industrialWorkshopId);
    if (t.industrialWorkshopKind) put('industrialWorkshopKind', t.industrialWorkshopKind);
    return e;
  }

  function serializeNpc(n) {
    if (!n) return null;
    const out = {};
    for (const k in n) {
      if (!Object.prototype.hasOwnProperty.call(n, k)) continue;
      if (k === '_world' || k === '_npcs' || k === 'traitSet') continue;
      if (k === '_cd') {
        out._cd = (n._cd && n._cd.length) ? Array.from(n._cd) : [];
        continue;
      }
      if (k === 'condemnedCase') {
        out._condemnedCaseId = (n.condemnedCase && n.condemnedCase.id) ? n.condemnedCase.id : 0;
        continue;
      }
      const v = n[k];
      if (typeof v === 'function') continue;
      out[k] = cloneJsonSafe(v);
    }
    return out;
  }

  function serialize(world, npcs = null, label = '') {
    if (!world) throw new Error('Sim.Save.serialize: missing world');
    const roster = npcs || world._npcsRef || [];
    const w = world.w;
    const h = world.h;
    const total = w * h;

    const tileIds = new Uint8Array(total);
    const tileTemps = new Float32Array(total);
    const tileMoist = new Float32Array(total);
    const tileFuel = new Uint16Array(total);
    const tileInteg = new Uint16Array(total);
    const tileExtras = [];

    for (let y = 0; y < h; y++) {
      const row = world.grid[y];
      const off = y * w;
      for (let x = 0; x < w; x++) {
        const idx = off + x;
        const t = row[x];
        tileIds[idx] = (t && t.type) ? (t.type.id | 0) : 0;
        tileTemps[idx] = t ? (Number(t.temp) || 0) : 18;
        tileMoist[idx] = t ? (Number(t.moisture) || 0) : 0.4;
        tileFuel[idx] = t ? Math.max(0, Math.min(65535, Math.round(t.fuel || 0))) : 0;
        tileInteg[idx] = t ? Math.max(0, Math.min(65535, Math.round(t.integrity || 0))) : 0;
        const ext = t ? extractTileExtras(t) : null;
        if (ext) tileExtras.push([idx, ext]);
      }
    }

    const wData = {};
    for (let i = 0; i < WORLD_SCALARS.length; i++) {
      const k = WORLD_SCALARS[i];
      if (world[k] !== undefined) wData[k] = world[k];
    }
    for (let i = 0; i < WORLD_STRUCTS.length; i++) {
      const k = WORLD_STRUCTS[i];
      if (world[k] !== undefined) wData[k] = cloneJsonSafe(world[k]);
    }
    wData.chronicle = (world.chronicle || []).map((e) => cloneJsonSafe(e));
    wData.outlandsIds = (world.outlands || []).map((o) => (o && o.id) ? o.id : (typeof o === 'number' ? o : 0)).filter((id) => id > 0);
    wData.typedArrays = {};
    for (let i = 0; i < WORLD_TYPED_ARRAYS.length; i++) {
      const [key] = WORLD_TYPED_ARRAYS[i];
      if (world[key]) wData.typedArrays[key] = encodeTypedArray(world[key]);
    }
    wData.gridData = {
      tileIds: encodeTypedArray(tileIds),
      tileTemps: encodeTypedArray(tileTemps),
      tileMoist: encodeTypedArray(tileMoist),
      tileFuel: encodeTypedArray(tileFuel),
      tileInteg: encodeTypedArray(tileInteg),
      tileExtras
    };

    const npcsData = new Array(roster.length);
    let alivePop = 0;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (n && n.alive) alivePop++;
      npcsData[i] = serializeNpc(n);
    }

    const meta = {
      day: world.day || 1,
      year: world.year || 1,
      season: world.season || 'Spring',
      hour: +(world.hour || 0).toFixed(2),
      pop: alivePop,
      estates: (world.estates && world.estates.length) || 0,
      murders: (world.stats && world.stats.murders) || 0,
      label: label || `Y${world.year || 1} ${world.season || 'Spring'} D${world.day || 1}`
    };

    return {
      format: SAVE_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      buildVersion: Sim.BUILD_VERSION || 'v2.0.0',
      savedAt: Date.now(),
      meta,
      world: wData,
      npcs: npcsData
    };
  }

  function deserialize(rawOrObj, targetWorld = null) {
    const data = (typeof rawOrObj === 'string') ? JSON.parse(rawOrObj) : rawOrObj;
    if (!data || data.format !== SAVE_FORMAT || !data.world || !Array.isArray(data.npcs)) {
      throw new Error('Invalid Emergent Sim save file format.');
    }
    const wData = data.world;
    const world = targetWorld || new Sim.World(null);
    world._generatingMap = true;

    // 1. Restore scalars & structured registries with forward-compatible defaults
    for (let i = 0; i < WORLD_SCALARS.length; i++) {
      const k = WORLD_SCALARS[i];
      if (wData[k] !== undefined) world[k] = wData[k];
    }
    for (let i = 0; i < WORLD_STRUCTS.length; i++) {
      const k = WORLD_STRUCTS[i];
      if (wData[k] !== undefined) world[k] = cloneJsonSafe(wData[k]);
    }
    world.chronicle = Array.isArray(wData.chronicle) ? cloneJsonSafe(wData.chronicle) : [];
    if (world.estateHistory === undefined || world.estateHistory === null) world.estateHistory = Object.create(null);
    if (!Array.isArray(world.abandonedSites)) world.abandonedSites = [];
    if (!Array.isArray(world.civicSiteCooldowns)) world.civicSiteCooldowns = [];
    if (!Array.isArray(world.constructionJobs)) world.constructionJobs = [];
    world._nextConstructionJobId = wData._nextConstructionJobId ?? (world.constructionJobs.length + 1);
    world._nextAbandonedSiteId = wData._nextAbandonedSiteId ?? (world.abandonedSites.length + 1);
    world._inConnectivityPass = false;
    for (const hidStr in world.estateHistory) {
      const hObj = world.estateHistory[hidStr];
      if (!hObj) continue;
      hObj.isVacant = Boolean(hObj.isVacant);
      hObj.derelictForSalvage = Boolean(hObj.derelictForSalvage);
      hObj.renovationTier = (typeof hObj.renovationTier === 'number' && hObj.renovationTier >= 1) ? Math.min(3, hObj.renovationTier | 0) : 1;
      hObj.vacantSinceDay = (typeof hObj.vacantSinceDay === 'number' && hObj.vacantSinceDay > 0)
        ? (hObj.vacantSinceDay | 0)
        : (hObj.isVacant ? (world.day || 1) : 0);
      hObj.encroachedResource = Boolean(hObj.encroachedResource);
      hObj.encroachmentGrievance = hObj.encroachmentGrievance ?? 0;
      hObj.condemnedForDemolition = Boolean(hObj.condemnedForDemolition);
      hObj.demolitionBlockedCount = hObj.demolitionBlockedCount ?? 0;
      hObj.owners = Array.isArray(hObj.owners) ? hObj.owners : [];
      hObj.ownerId = hObj.ownerId ?? (hObj.owners.length > 0 ? hObj.owners[0] : 0);
      hObj.pendingHeirId = hObj.pendingHeirId ?? 0;
      hObj.vacatedDay = hObj.vacatedDay ?? -1;
      hObj.customName = (typeof hObj.customName === 'string') ? hObj.customName : '';
      hObj.builtDay = (typeof hObj.builtDay === 'number' && hObj.builtDay > 0) ? (hObj.builtDay | 0) : 1;
    }
    world.mapArchetype = wData.mapArchetype ?? 'classic_valley';
    world.worldSeed = (typeof wData.worldSeed === 'string') ? wData.worldSeed : '';
    world.startingVibe = (wData.startingVibe === 'high_drama') ? 'high_drama' : 'standard';
    world.spawnAnchorX = wData.spawnAnchorX ?? (world.w >> 1);
    world.spawnAnchorY = wData.spawnAnchorY ?? (world.h >> 1);
    world.civicMarks = wData.civicMarks ?? 45;
    if (!world.civicMarksBreakdown || typeof world.civicMarksBreakdown !== 'object') {
      world.civicMarksBreakdown = { prosperity: (world.stats && world.stats.civicMarksEarned) || 0, petitions: 0, milestones: 0 };
    }
    world.frontierPurchasedCount = wData.frontierPurchasedCount ?? 0;
    if (!world.frontierChunks || typeof world.frontierChunks !== 'object') {
      world.frontierChunks = { center: true, north: false, south: false, west: false, east: false, nw: false, ne: false, sw: false, se: false };
    }
    if (!world.civicPetition || typeof world.civicPetition !== 'object') {
      world.civicPetition = world.createDefaultCivicPetition ? world.createDefaultCivicPetition() : { active: false, id: '', title: '', desc: '', reward: 0, category: '', startedDay: 0, startMetric: 0, progress: 0, target: 1, nextOfferDay: 2, completedIds: [], dismissedCount: 0 };
    }
    if (!world.completedMilestones || typeof world.completedMilestones !== 'object') {
      world.completedMilestones = Object.create(null);
    }
    if (world.civicPetition && typeof world.civicPetition === 'object') {
      world.civicPetition.expiredCount = world.civicPetition.expiredCount ?? 0;
    }
    if (!world.establishedInstitutions || typeof world.establishedInstitutions !== 'object') {
      world.establishedInstitutions = {
        blacksmith: false, blacksmithEstablishedDay: 0, blacksmithVacantSinceDay: 0, blacksmithStationX: -1, blacksmithStationY: -1,
        alchemist: false, alchemistEstablishedDay: 0, alchemistVacantSinceDay: 0, alchemistStationX: -1, alchemistStationY: -1
      };
    } else {
      const ei = world.establishedInstitutions;
      ei.blacksmith = Boolean(ei.blacksmith);
      ei.blacksmithEstablishedDay = ei.blacksmithEstablishedDay ?? 0;
      ei.blacksmithVacantSinceDay = ei.blacksmithVacantSinceDay ?? 0;
      ei.blacksmithStationX = ei.blacksmithStationX ?? -1;
      ei.blacksmithStationY = ei.blacksmithStationY ?? -1;
      ei.alchemist = Boolean(ei.alchemist);
      ei.alchemistEstablishedDay = ei.alchemistEstablishedDay ?? 0;
      ei.alchemistVacantSinceDay = ei.alchemistVacantSinceDay ?? 0;
      ei.alchemistStationX = ei.alchemistStationX ?? -1;
      ei.alchemistStationY = ei.alchemistStationY ?? -1;
    }
    if (world.rebuildUnlockedTileGrid) world.rebuildUnlockedTileGrid();
    world.lowPopCaravanNextDay = wData.lowPopCaravanNextDay ?? 0;
    if (!world.sectorManagers || typeof world.sectorManagers !== 'object') {
      world.sectorManagers = { industry: 0, food: 0, security: 0, culture: 0 };
    } else if (world.sectorManagers.culture === undefined) {
      world.sectorManagers.culture = 0;
    }
    if (!world.sectorUnlocked || typeof world.sectorUnlocked !== 'object') {
      world.sectorUnlocked = { industry: false, food: false, security: false, culture: false };
    } else if (world.sectorUnlocked.culture === undefined) {
      world.sectorUnlocked.culture = false;
    }
    if (!world.directives || typeof world.directives !== 'object') {
      world.directives = {
        industry: { task: '', expiresAt: 0, issuedBy: 0 },
        food: { task: '', expiresAt: 0, issuedBy: 0 },
        security: { task: '', expiresAt: 0, issuedBy: 0 },
        culture: { task: '', expiresAt: 0, issuedBy: 0 }
      };
    } else if (!world.directives.culture) {
      world.directives.culture = { task: '', expiresAt: 0, issuedBy: 0 };
    }
    if (!world.sectorCaucuses || typeof world.sectorCaucuses !== 'object') {
      world.sectorCaucuses = { industry: null, food: null, security: null, culture: null };
    } else if (world.sectorCaucuses.culture === undefined) {
      world.sectorCaucuses.culture = null;
    }
    world.isCustomSeed = Boolean(wData.isCustomSeed);
    world.suppressEarlyGuestRoll = Boolean(wData.suppressEarlyGuestRoll);
    world.crossroadsWavesWithoutGuest = wData.crossroadsWavesWithoutGuest ?? 0;
    world.unlockedBowlingProp = Boolean(wData.unlockedBowlingProp);
    world.darkSmiteCooldownUntil = wData.darkSmiteCooldownUntil ?? 0;
    world._nextPetId = wData._nextPetId ?? 1;
    world.lightningProsthetics = wData.lightningProsthetics ?? 0;
    if (!world.seenSpecialGuests || typeof world.seenSpecialGuests !== 'object') world.seenSpecialGuests = Object.create(null);
    if (!Array.isArray(world.pets)) world.pets = [];
    if (!Array.isArray(world.webTraps)) world.webTraps = [];
    if (!Array.isArray(world.relicHoles)) world.relicHoles = [];
    if (!world._awakenedDisciplines || typeof world._awakenedDisciplines !== 'object') world._awakenedDisciplines = Object.create(null);
    world._activeGuests = [];
    world._activeGuestById = Object.create(null);
    world._activeGuestCount = 0;
    world._activeGuestTick = -1;
    world.frontierGroundsVoucher = wData.frontierGroundsVoucher ?? 0;
    world._dailyCraftMarks = wData._dailyCraftMarks ?? 0;
    world._dailyCraftMarksDay = wData._dailyCraftMarksDay ?? (world.day || 1);
    world._nextPlayerPropId = wData._nextPlayerPropId ?? 1;
    world._nextArenaBoutId = wData._nextArenaBoutId ?? 1;
    world._nextArenaBoutTick = wData._nextArenaBoutTick ?? 0;
    world._nextSeasonalDecorId = wData._nextSeasonalDecorId ?? 1;
    world._clanFoundCooldownUntilDay = wData._clanFoundCooldownUntilDay ?? 0;
    world._nextMarriageTick = wData._nextMarriageTick ?? 0;
    world._nextBetrothalTick = wData._nextBetrothalTick ?? 0;
    if (!Array.isArray(world.seasonalDecor)) world.seasonalDecor = [];
    if (typeof wData.yearFestivalMask === 'number' && wData.yearFestivalMask >= 0 && wData.yearFestivalMask <= 15) {
      world.yearFestivalMask = wData.yearFestivalMask | 0;
      world.festivalMaskYear = wData.festivalMaskYear ?? (world.year || 1);
    } else if (world.rollYearFestivalMask) {
      world.rollYearFestivalMask(false);
    }
    if (!Array.isArray(world.playerProps)) world.playerProps = [];
    for (let pi = 0; pi < world.playerProps.length; pi++) {
      const pp = world.playerProps[pi];
      if (!pp) continue;
      pp.useCount = pp.useCount ?? 0;
      pp.lastUsedTick = pp.lastUsedTick ?? -1;
      pp.activeUntilTick = pp.activeUntilTick ?? 0;
      pp.activeMode = pp.activeMode ?? '';
      pp.activeNpcId = pp.activeNpcId ?? 0;
      pp.activeActorX = pp.activeActorX ?? -1;
      pp.activeActorY = pp.activeActorY ?? -1;
      pp.activeStartTick = pp.activeStartTick ?? 0;
      pp.tomatoCount = pp.tomatoCount ?? 0;
      pp.spectatorCount = pp.spectatorCount ?? 0;
    }
    if (!Array.isArray(world.arenas)) world.arenas = [];
    if (world.createDefaultMarketDay) {
      const defMd = world.createDefaultMarketDay();
      if (wData.marketDay && typeof wData.marketDay === 'object') {
        world.marketDay = Object.assign(defMd, wData.marketDay);
      } else {
        defMd.nextMarketDay = Math.max(12, (world.day || 1) + 4);
        world.marketDay = defMd;
      }
    }
    if (world.createDefaultCrossroads) {
      const defCr = world.createDefaultCrossroads();
      if (wData.crossroads && typeof wData.crossroads === 'object') {
        world.crossroads = Object.assign(defCr, wData.crossroads);
        if (!Array.isArray(world.crossroads.bands)) world.crossroads.bands = [];
      } else {
        defCr.nextWaveDay = Math.max(4, (world.day || 1) + 2);
        world.crossroads = defCr;
      }
    }
    world.crossroadsUiAttached = false;
    if (world.stats) {
      world.stats.crossroadsEvents = world.stats.crossroadsEvents ?? 0;
      world.stats.crossroadsAdmitted = world.stats.crossroadsAdmitted ?? 0;
      world.stats.crossroadsBarred = world.stats.crossroadsBarred ?? 0;
    }
    if (!Array.isArray(world.tomatoThrows)) {
      world.tomatoThrows = new Array(world.MAX_TOMATO_THROWS || 12);
      for (let ti = 0; ti < world.tomatoThrows.length; ti++) {
        world.tomatoThrows[ti] = { active: false, fromX: 0, fromY: 0, toX: 0, toY: 0, startTick: 0, durationTicks: 14, throwerId: 0, targetId: 0 };
      }
    }
    world.smiteCooldownUntil = world.smiteCooldownUntil ?? 0;
    world.coinTossCooldownUntil = world.coinTossCooldownUntil ?? 0;
    world._nextDroppedCoinId = world._nextDroppedCoinId ?? 1;
    if (!Array.isArray(world.smiteStrikes)) {
      world.smiteStrikes = new Array(world.MAX_SMITE_FX || 4);
      for (let si = 0; si < world.smiteStrikes.length; si++) {
        world.smiteStrikes[si] = { active: false, x: 0, y: 0, startTick: 0, victimId: 0 };
      }
    }
    if (!Array.isArray(world.scorchMarks)) {
      world.scorchMarks = new Array(world.MAX_SCORCH_MARKS || 8);
      for (let mi = 0; mi < world.scorchMarks.length; mi++) {
        world.scorchMarks[mi] = { active: false, x: 0, y: 0, startTick: 0, endTick: 0 };
      }
    }
    if (!Array.isArray(world.droppedCoins)) {
      world.droppedCoins = new Array(world.MAX_DROPPED_COINS || 6);
      for (let ci = 0; ci < world.droppedCoins.length; ci++) {
        world.droppedCoins[ci] = { active: false, id: 0, x: 0, y: 0, startTick: 0, expireTick: 0, claimedById: 0 };
      }
      world._activeDroppedCoinCount = 0;
    } else {
      let ac = 0;
      for (let ci = 0; ci < world.droppedCoins.length; ci++) {
        if (world.droppedCoins[ci] && world.droppedCoins[ci].active) ac++;
      }
      world._activeDroppedCoinCount = ac;
    }
    if (!world.bushShakeCooldowns) world.bushShakeCooldowns = Object.create(null);
    if (!world.playerDecrees || typeof world.playerDecrees !== 'object') {
      world.playerDecrees = {
        tavernRoundCooldownUntil: 0, tavernRoundUntil: 0,
        plazaBellCooldownUntil: 0, plazaBellUntil: 0, plazaBellX: -1, plazaBellY: -1,
        patrolSurgeCooldownUntil: 0, patrolSurgeUntil: 0, patrolSurgeX: -1, patrolSurgeY: -1, patrolSurgeRadius: 10
      };
    }
    if (!Array.isArray(world.industrialWorkshops)) world.industrialWorkshops = [];
    world._nextIndustrialWorkshopId = world._nextIndustrialWorkshopId ?? 1;
    if (!world.feudPairs) world.feudPairs = Object.create(null);
    if (!world.brawlTruceUntil) world.brawlTruceUntil = Object.create(null);
    if (!world._estateFireAlertTick) world._estateFireAlertTick = Object.create(null);
    if (!world._lastAlertedExileTick) world._lastAlertedExileTick = Object.create(null);
    if (!world._announcedManors) world._announcedManors = Object.create(null);
    if (!world._knowledgeLostEstates) world._knowledgeLostEstates = Object.create(null);
    if (!world.recentDeathsByName) world.recentDeathsByName = Object.create(null);
    if (!world._pinColorSlot) world._pinColorSlot = Object.create(null);

    // 2. Restore auxiliary TypedArrays
    if (wData.typedArrays) {
      for (let i = 0; i < WORLD_TYPED_ARRAYS.length; i++) {
        const [key, Ctor] = WORLD_TYPED_ARRAYS[i];
        const dec = decodeTypedArray(wData.typedArrays[key], Ctor);
        if (dec && world[key] && dec.length === world[key].length) {
          world[key].set(dec);
        }
      }
      world.estateGrid = world.lotEstateGrid;
    }
    // v2.8.1: Ignore/zero legacy trafficGrid desire-path counters while keeping Mason-built roadGrid & isRoadDirt intact.
    if (world.trafficGrid) world.trafficGrid.fill(0);
    world._roadSkipUntil = Object.create(null);
    if (world.recountZoneGrids) world.recountZoneGrids();
    world.zoningOrdinanceActive = Boolean(world.zoningOrdinanceActive);
    world.zoningOrdinanceCooldownUntilDay = world.zoningOrdinanceCooldownUntilDay ?? 0;
    world.surveyMode = Boolean(world.surveyMode);
    if (world.stats) {
      world.stats.zoningViolations = world.stats.zoningViolations ?? 0;
      world.stats.clearTilesReclaimed = world.stats.clearTilesReclaimed ?? 0;
      world.stats.storedQuenchFlasks = world.stats.storedQuenchFlasks ?? 0;
      world.stats.firesQuenched = world.stats.firesQuenched ?? 0;
      world.stats.bucketDouses = world.stats.bucketDouses ?? 0;
      world.stats.cropRaids = world.stats.cropRaids ?? 0;
    }
    world.hunterComplaints = Array.isArray(world.hunterComplaints) ? world.hunterComplaints : [];
    world._nextHunterComplaintId = world._nextHunterComplaintId ?? 1;
    world._wildStepOut = { x: 0, y: 0 };
    if (Array.isArray(world.wildlife)) {
      for (let wi = 0; wi < world.wildlife.length; wi++) {
        const an = world.wildlife[wi];
        if (!an || typeof an !== 'object') continue;
        an.grazeCd = an.grazeCd ?? 0;
        an.raidTargetX = an.raidTargetX ?? -1;
        an.raidTargetY = an.raidTargetY ?? -1;
        an.raidTargetKind = an.raidTargetKind ?? '';
        an.lastRaidedTick = an.lastRaidedTick ?? -9999;
        an.lastRaidedX = an.lastRaidedX ?? -1;
        an.lastRaidedY = an.lastRaidedY ?? -1;
        an.bountyUntil = an.bountyUntil ?? 0;
        an.bountyById = an.bountyById ?? 0;
      }
    }
    world.mootQuenchFlasks = wData.mootQuenchFlasks ?? 0;
    if (world.alchemyFormulas && typeof world.alchemyFormulas === 'object') {
      world.alchemyFormulas.quenchFlask = Boolean(world.alchemyFormulas.quenchFlask ?? false);
    }
    if (world.tavern && typeof world.tavern === 'object') {
      world.tavern.doorX2 = world.tavern.doorX2 ?? world.tavern.doorX;
      world.tavern.isStoneFortified = Boolean(world.tavern.isStoneFortified ?? false);
      if (!Array.isArray(world.tavern.doors)) {
        world.tavern.doors = (world.tavern.doorX2 !== world.tavern.doorX)
          ? [[world.tavern.doorX, world.tavern.doorY], [world.tavern.doorX2, world.tavern.doorY]]
          : [[world.tavern.doorX, world.tavern.doorY]];
      }
    }
    if (world.tavernProject && typeof world.tavernProject === 'object') {
      world.tavernProject.doorX2 = world.tavernProject.doorX2 ?? world.tavernProject.doorX;
      world.tavernProject.stoopX2 = world.tavernProject.stoopX2 ?? world.tavernProject.stoopX;
    }

    // 3. Reconstruct tile grid + sparse tileExtras
    const gd = wData.gridData;
    const tileById = getTileById();
    const T = Sim.CONFIG.TILES;
    const w = world.w;
    const h = world.h;
    const tileIds = decodeTypedArray(gd && gd.tileIds, Uint8Array);
    const tileTemps = decodeTypedArray(gd && gd.tileTemps, Float32Array);
    const tileMoist = decodeTypedArray(gd && gd.tileMoist, Float32Array);
    const tileFuel = decodeTypedArray(gd && gd.tileFuel, Uint16Array);
    const tileInteg = decodeTypedArray(gd && gd.tileInteg, Uint16Array);

    world.grid = new Array(h);
    for (let y = 0; y < h; y++) {
      const row = new Array(w);
      const off = y * w;
      for (let x = 0; x < w; x++) {
        const idx = off + x;
        const tp = (tileIds && tileById[tileIds[idx]]) ? tileById[tileIds[idx]] : T.GRASS;
        const tile = world.createTile(tp);
        if (tileTemps) tile.temp = tileTemps[idx];
        if (tileMoist) tile.moisture = tileMoist[idx];
        if (tileFuel) tile.fuel = tileFuel[idx];
        if (tileInteg) tile.integrity = tileInteg[idx];
        row[x] = tile;
      }
      world.grid[y] = row;
    }

    if (gd && Array.isArray(gd.tileExtras)) {
      for (let i = 0; i < gd.tileExtras.length; i++) {
        const pair = gd.tileExtras[i];
        if (!pair || pair.length < 2) continue;
        const idx = pair[0];
        const ext = pair[1];
        const tx = idx % w;
        const ty = (idx / w) | 0;
        const tile = world.grid[ty] && world.grid[ty][tx];
        if (!tile || !ext) continue;
        for (const k in ext) {
          tile[k] = cloneJsonSafe(ext[k]);
        }
        if (tile.apothecary && typeof tile.apothecary === 'object') {
          tile.apothecary.quenchFlask = tile.apothecary.quenchFlask ?? 0;
        }
      }
    }

    // 4. Hydrate NPC instances with NPC.prototype & forward-compatible defaults
    const cdLegacyKeys = Array.isArray(Sim.CD_LEGACY_KEYS) ? Sim.CD_LEGACY_KEYS : [];
    const cdLegacySet = Object.create(null);
    for (let li = 0; li < cdLegacyKeys.length; li++) cdLegacySet[cdLegacyKeys[li][0]] = 1;
    const cdCount = (Sim.CD && Sim.CD.COUNT) ? Sim.CD.COUNT : 28;
    const npcs = new Array(data.npcs.length);
    for (let i = 0; i < data.npcs.length; i++) {
      const nd = data.npcs[i];
      if (!nd) continue;
      const n = new Sim.NPC(nd.id, nd.name, nd.x, nd.y, {
        ageDays: nd.ageDays,
        gen: nd.gen,
        isCommonfolk: nd.isCommonfolk,
        traits: Array.isArray(nd.traits) ? nd.traits : []
      });
      for (const k in nd) {
        if (!Object.prototype.hasOwnProperty.call(nd, k)) continue;
        if (k === '_condemnedCaseId' || k === 'traitSet' || k === '_cd' || cdLegacySet[k]) continue;
        n[k] = cloneJsonSafe(nd[k]);
      }
      // v2.2.3: Restore consolidated Int32Array cooldown buffer (zero-filling any newly added slots)
      n._cd = new Int32Array(cdCount);
      if (Array.isArray(nd._cd)) {
        const copyLen = Math.min(nd._cd.length, cdCount);
        for (let ci = 0; ci < copyLen; ci++) n._cd[ci] = nd._cd[ci] | 0;
      } else {
        for (let li = 0; li < cdLegacyKeys.length; li++) {
          const lKey = cdLegacyKeys[li][0];
          const lSlot = cdLegacyKeys[li][1];
          if (nd[lKey] !== undefined && lSlot < cdCount) n._cd[lSlot] = nd[lKey] | 0;
        }
      }
      // Sanitize removed legacy traits on load (one-line alias map)
      const LEGACY_TRAIT_ALIASES = { bridgewright: 'master_mason' };
      const sanitizeLegacyTraits = (arr) => {
        if (!Array.isArray(arr)) return [];
        const hasSlothful = arr.indexOf('slothful') >= 0;
        const out = [];
        for (let ti = 0; ti < arr.length; ti++) {
          const raw = arr[ti];
          if (typeof raw !== 'string' || !raw) continue;
          const mapped = Object.prototype.hasOwnProperty.call(LEGACY_TRAIT_ALIASES, raw)
            ? LEGACY_TRAIT_ALIASES[raw]
            : raw;
          if (!mapped) continue;
          if (mapped === 'master_mason' && hasSlothful) continue;
          if (out.indexOf(mapped) < 0) out.push(mapped);
        }
        return out;
      };
      if (Array.isArray(n.traits)) n.traits = sanitizeLegacyTraits(n.traits);
      if (Array.isArray(n.bornTraits)) n.bornTraits = sanitizeLegacyTraits(n.bornTraits);
      // Rebuild fast traitSet lookup
      n.traitSet = Object.create(null);
      if (Array.isArray(n.traits)) {
        for (let ti = 0; ti < n.traits.length; ti++) n.traitSet[n.traits[ti]] = true;
      }
      // Forward-compatible v2.0.0i arrest/escort defaults
      n.jailedSinceTick = nd.jailedSinceTick ?? 0;
      n.arrestWantedUntil = nd.arrestWantedUntil ?? 0;
      n.nightshadeResidueTimer = nd.nightshadeResidueTimer ?? 0;
      n.nightshadeDosedVictimId = nd.nightshadeDosedVictimId ?? 0;
      n.nightshadeDosedTick = nd.nightshadeDosedTick ?? 0;
      n.warmingUpIndoors = Boolean(nd.warmingUpIndoors ?? false);
      n._warmFailTicks = nd._warmFailTicks ?? 0;
      n._guildOfficeNextTick = nd._guildOfficeNextTick ?? 0;
      n._guildOfficeShiftTicks = nd._guildOfficeShiftTicks ?? 0;
      n._theftTrialCooldownUntil = nd._theftTrialCooldownUntil ?? 0;
      n.detainedById = nd.detainedById ?? 0;
      n.renderX = Number.isFinite(nd.renderX) ? nd.renderX : n.x;
      n.renderY = Number.isFinite(nd.renderY) ? nd.renderY : n.y;
      n.rx = n.renderX;
      n.ry = n.renderY;
      n.facing = Number.isFinite(nd.facing) ? (nd.facing | 0) : 0;
      n.walkPhase = Number.isFinite(nd.walkPhase) ? nd.walkPhase : 0;
      n.escortPrisonerId = nd.escortPrisonerId ?? 0;
      n._escortTicks = nd._escortTicks ?? 0;
      n._pendingJailDays = nd._pendingJailDays ?? 0;
      n._pendingJailReason = nd._pendingJailReason ?? '';
      n._pendingJailShort = Boolean(nd._pendingJailShort ?? false);
      n._pendingRemandCaseId = nd._pendingRemandCaseId ?? 0;
      n._callingRetentionUntil = nd._callingRetentionUntil ?? 0;
      n.voteSessionId = nd.voteSessionId ?? 0;
      n.voteStage = nd.voteStage ?? 0;
      n._romanceReboundUntil = nd._romanceReboundUntil ?? 0;
      const legacyPid = nd.bondPartnerId ?? nd.partnerId ?? nd.spouseId ?? 0;
      const hasLegacySpouse = Boolean((nd.partnerId || 0) > 0 || (nd.spouseId || 0) > 0);
      n.bondStage = nd.bondStage !== undefined ? (nd.bondStage | 0) : (hasLegacySpouse ? 3 : 0);
      n.bondPartnerId = n.bondStage > 0 ? (legacyPid | 0) : 0;
      n.bondStageStartTick = nd.bondStageStartTick ?? 0;
      n.bondStageSinceTick = nd.bondStageSinceTick ?? nd.bondStageStartTick ?? 0;
      n.bondDevotion = nd.bondDevotion !== undefined ? nd.bondDevotion : (n.bondStage === 3 ? 65 : (n.bondStage > 0 ? 35 : 0));
      n.bondStrain = nd.bondStrain ?? 0;
      n.bondHoneymoonUntilTick = nd.bondHoneymoonUntilTick ?? 0;
      n._homewreckerCooldownUntil = nd._homewreckerCooldownUntil ?? 0;
      n._affairTargetId = nd._affairTargetId ?? 0;
      n._affairProgress = nd._affairProgress ?? 0;
      n._affairLastTick = nd._affairLastTick ?? 0;
      n._pendingFireX = nd._pendingFireX ?? -1;
      n._pendingFireY = nd._pendingFireY ?? -1;
      n._pendingFireKind = nd._pendingFireKind ?? 0;
      n._taskHystTag = nd._taskHystTag ?? '';
      n._taskCommitTag = nd._taskCommitTag ?? '';
      n._taskCommitLabel = nd._taskCommitLabel ?? '';
      n._foodDeliveryTargetId = nd._foodDeliveryTargetId ?? 0;
      n._zoningOffenses = nd._zoningOffenses ?? 0;
      n.convictedCriminal = Boolean(nd.convictedCriminal);
      n._returnNearCampUntil = nd._returnNearCampUntil ?? 0;
      n._shadowCooldownUntil = nd._shadowCooldownUntil ?? 0;
      n._quarryWeatherCdUntil = nd._quarryWeatherCdUntil ?? 0;
      n._mootSeatedSessionId = nd._mootSeatedSessionId ?? 0;
      n._mootSeatedX = nd._mootSeatedX ?? -1;
      n._mootSeatedY = nd._mootSeatedY ?? -1;
      n._blackmailDebtToId = nd._blackmailDebtToId ?? 0;
      n._warmthRetreatLock = Boolean(nd._warmthRetreatLock);
      n.pilloryCount = nd.pilloryCount ?? 0;
      n.civicDisqualifiedUntilDay = nd.civicDisqualifiedUntilDay ?? 0;
      n.hasQuenchFlask = nd.hasQuenchFlask ? 1 : 0;
      n.hasWaterBucket = nd.hasWaterBucket ? 1 : 0;
      n._fireTargetX = nd._fireTargetX ?? -1;
      n._fireTargetY = nd._fireTargetY ?? -1;
      if (nd._roadJob && typeof nd._roadJob === 'object' && Array.isArray(nd._roadJob.tiles)) {
        n._roadJob = {
          kind: String(nd._roadJob.kind || 'door_spur'),
          targetKey: String(nd._roadJob.targetKey || ''),
          tiles: nd._roadJob.tiles.slice(0, 32),
          idx: Math.max(0, nd._roadJob.idx | 0),
          wantCobble: Boolean(nd._roadJob.wantCobble),
          skipped: Math.max(0, nd._roadJob.skipped | 0)
        };
      } else {
        n._roadJob = null;
      }
      n._prev2X = nd._prev2X ?? -1;
      n._prev2Y = nd._prev2Y ?? -1;
      n._oscCount = nd._oscCount ?? 0;
      n.avoidTileX = nd.avoidTileX ?? -1;
      n.avoidTileY = nd.avoidTileY ?? -1;
      n.avoidUntilTick = nd.avoidUntilTick ?? 0;
      n._lastAleDrinkTick = nd._lastAleDrinkTick ?? 0;
      if (n.bondStage === 3 && n.bondPartnerId > 0) n.partnerId = n.bondPartnerId;
      n.voteChoiceLabel = nd.voteChoiceLabel ?? '';
      n._voteUrnTicks = nd._voteUrnTicks ?? 0;
      n._voteLobbiedBy = nd._voteLobbiedBy ?? 0;
      n._voteLobbyNudge = nd._voteLobbyNudge ?? 0;
      n._voteLobbyCandidateId = nd._voteLobbyCandidateId ?? 0;
      n.facingX = nd.facingX ?? 0;
      n.facingY = nd.facingY ?? 1;
      n.isPresidingOnDais = Boolean(nd.isPresidingOnDais ?? false);
      n._graduatedFromLoft = Boolean(nd._graduatedFromLoft ?? false);
      if (n.homeProject && typeof n.homeProject === 'object') {
        n.homeProject.lastProgressTick = n.homeProject.lastProgressTick ?? (world.tickCount || 0);
        if (Array.isArray(world.constructionJobs)) {
          for (let ji = 0; ji < world.constructionJobs.length; ji++) {
            const cj = world.constructionJobs[ji];
            if (cj && ((n.homeProject.jobId > 0 && cj.jobId === n.homeProject.jobId) ||
                       (cj.x0 === n.homeProject.x0 && cj.y0 === n.homeProject.y0 && cj.w === n.homeProject.w && cj.h === n.homeProject.h))) {
              n.homeProject = cj;
              break;
            }
          }
        }
      }
      n._masonJobId = 0;
      n._masonJobUntil = 0;
      n._cfHaulDomain = '';
      n._cfHaulMat = '';
      n._cfHaulTargetX = -1;
      n._cfHaulTargetY = -1;
      n._cfHaulSiteKey = '';
      n._cfHaulUntil = 0;
      n._exileShelterCdUntil = nd._exileShelterCdUntil ?? 0;
      n._exileCampUntil = nd._exileCampUntil ?? 0;
      n._exileCampCooldownUntil = nd._exileCampCooldownUntil ?? 0;
      n._exileCampX = nd._exileCampX ?? -1;
      n._exileCampY = nd._exileCampY ?? -1;
      n._brawlWins = nd._brawlWins ?? 0;
      n._brawlsBroken = nd._brawlsBroken ?? 0;
      n._winterColdFlag = Boolean(nd._winterColdFlag);
      n._traumaHomeFireDone = Boolean(nd._traumaHomeFireDone);
      n._traitCompatCdUntil = nd._traitCompatCdUntil ?? 0;
      n._crimeDeferUntil = nd._crimeDeferUntil ?? 0;
      n._morgueSlabRetryUntil = nd._morgueSlabRetryUntil ?? 0;
      n.bloodiedCaseId = nd.bloodiedCaseId ?? 0;
      n.bloodiedVictimId = nd.bloodiedVictimId ?? 0;
      n.washedBloodCaseId = nd.washedBloodCaseId ?? 0;
      n.washedBloodVictimId = nd.washedBloodVictimId ?? 0;
      n.lastSawBloodiedCaseId = nd.lastSawBloodiedCaseId ?? 0;
      n.lastSawBloodiedVictimId = nd.lastSawBloodiedVictimId ?? 0;
      n._fishShoalId = nd._fishShoalId ?? 0;
      n._fishCastTicks = nd._fishCastTicks ?? 0;
      n._fishCastX = nd._fishCastX ?? -1;
      n._fishCastY = nd._fishCastY ?? -1;
      n.fishCaught = nd.fishCaught ?? 0;
      n._smokeFishProg = nd._smokeFishProg ?? 0;
      n._poisonBuyerId = nd._poisonBuyerId ?? 0;
      n._poisonMeetUntil = nd._poisonMeetUntil ?? 0;
      n.fun = nd.fun ?? 65;
      n.whetstoneBoostUntil = nd.whetstoneBoostUntil ?? 0;
      n.marketCurioCount = nd.marketCurioCount ?? 0;
      n.coins = (nd.coins !== undefined) ? (nd.coins | 0) : ((n.id * 7) % 9);
      n._marketDwellUntil = 0;
      n._marketTradeDone = false;
      n._benchPropId = nd._benchPropId ?? 0;
      n._benchX = nd._benchX ?? -1;
      n._benchY = nd._benchY ?? -1;
      n._benchUntil = nd._benchUntil ?? 0;
      n._parkChatDoneTick = nd._parkChatDoneTick ?? 0;
      n._comfortBuffDay = nd._comfortBuffDay ?? 0;
      n.smithyAffinity = nd.smithyAffinity ?? 0;
      n.alchemyAffinity = nd.alchemyAffinity ?? 0;
      n.inPillory = Boolean(nd.inPillory ?? false);
      n.pilloryX = nd.pilloryX ?? -1;
      n.pilloryY = nd.pilloryY ?? -1;
      n.pilloryUntilTick = nd.pilloryUntilTick ?? 0;
      n.pilloryReason = nd.pilloryReason ?? '';
      n.pilloryTomatoesHit = nd.pilloryTomatoesHit ?? 0;
      n.pendingPillory = Boolean(nd.pendingPillory ?? false);
      n.pendingPilloryReason = nd.pendingPilloryReason ?? '';
      n.pendingPilloryUntilTick = nd.pendingPilloryUntilTick ?? 0;
      n.pendingPilloryTicks = nd.pendingPilloryTicks ?? 0;
      n.inArenaBoutId = nd.inArenaBoutId ?? 0;
      n._festiveMode = nd._festiveMode ?? '';
      n._festiveKind = nd._festiveKind ?? '';
      n._festiveTx = nd._festiveTx ?? -1;
      n._festiveTy = nd._festiveTy ?? -1;
      n.entPropId = nd.entPropId ?? 0;
      n.entMode = nd.entMode ?? '';
      n.entTicksLeft = nd.entTicksLeft ?? 0;
      n.entPhase = nd.entPhase ?? 0;
      n._entMinEndMs = 0;
      n._entMaxEndMs = 0;
      n._entRewardGranted = Boolean(nd._entRewardGranted ?? false);
      n._funPropTargetId = 0;
      n._funPropTargetKind = '';
      n._funPropWalkUntil = 0;
      n._lastFunPropKind = nd._lastFunPropKind ?? '';
      n._lastFunPropId = nd._lastFunPropId ?? 0;
      n._lastFunPropTick = (typeof nd._lastFunPropTick === 'number') ? nd._lastFunPropTick : -9999;
      n._prevFunPropKind = nd._prevFunPropKind ?? '';
      n._entWaitTicks = 0;
      n._entDicePartnerId = 0;
      const nameBase = String(n.name || '').trim().split(/\s+/)[0].replace(/[^A-Za-z]/g, '').toLowerCase();
      const explicitMapG = (Sim.NAME_GENDER_MAP && nameBase) ? Sim.NAME_GENDER_MAP[nameBase] : '';
      const fallbackFem = (Sim.Appearances && Sim.Appearances.getGenderForName)
        ? (Sim.Appearances.getGenderForName(n.name) === 'F' ? 1 : 0)
        : 0;
      n.isFemale = (explicitMapG === 'F')
        ? 1
        : (explicitMapG === 'M' ? 0 : (nd.isFemale !== undefined ? (nd.isFemale ? 1 : 0) : fallbackFem));
      const rawLook = (typeof nd.lookBits === 'number' && nd.lookBits > 0)
        ? (nd.lookBits >>> 0)
        : (Sim.Appearances ? Sim.Appearances.deriveLegacyLookBits(n.id, n.name) : 0);
      n.lookBits = (Sim.Appearances && Sim.Appearances.sanitizeLookBitsForGender)
        ? Sim.Appearances.sanitizeLookBitsForGender(rawLook, n.isFemale)
        : rawLook;
      n.battleScars = Math.max(0, Math.min(3, (nd.battleScars ?? 0) | 0));
      if (n.calling === 'Angler') n.calling = 'Hunter';
      if (n.formerCalling === 'Angler') n.formerCalling = 'Hunter';
      if (n.inventory) {
        n.inventory.rawFish = n.inventory.rawFish ?? 0;
        n.inventory.smokedFish = n.inventory.smokedFish ?? 0;
        if (n.clampInventory) n.clampInventory();
      }
      // Re-link condemnedCase reference
      if (nd._condemnedCaseId > 0 && world.activeCases) {
        for (let ci = 0; ci < world.activeCases.length; ci++) {
          if (world.activeCases[ci] && world.activeCases[ci].id === nd._condemnedCaseId) {
            n.condemnedCase = world.activeCases[ci];
            break;
          }
        }
      }
      // Ensure null-prototype maps remain clean
      if (!n.trust || typeof n.trust !== 'object') n.trust = Object.create(null);
      if (!n.suspicion || typeof n.suspicion !== 'object') n.suspicion = Object.create(null);
      n._world = world;
      n._npcs = npcs;
      npcs[i] = n;
    }

    // 5. Re-link world cross-references & rebuild derived spatial caches/LUTs
    world._npcsRef = npcs;
    world.outlands = [];
    if (Array.isArray(wData.outlandsIds)) {
      for (let i = 0; i < wData.outlandsIds.length; i++) {
        const oid = wData.outlandsIds[i];
        const oNpc = npcs[oid - 1];
        if (oNpc && oNpc.alive) world.outlands.push(oNpc);
      }
    }
    world._clanById = Object.create(null);
    if (Array.isArray(world.clans)) {
      for (let i = 0; i < world.clans.length; i++) {
        const cl = world.clans[i];
        if (cl && cl.id > 0) world._clanById[cl.id] = cl;
      }
    }
    // Re-link world.crimeScenes entries to matching tile.crimeScene objects
    if (Array.isArray(world.crimeScenes)) {
      for (let i = 0; i < world.crimeScenes.length; i++) {
        const cs = world.crimeScenes[i];
        if (!cs) continue;
        if (!Array.isArray(cs.alibiJailedIds)) cs.alibiJailedIds = [];
        if (!world.inBounds(cs.x, cs.y)) continue;
        const ct = world.grid[cs.y][cs.x];
        if (ct && ct.crimeScene && ct.crimeScene.id === cs.id) {
          if (!Array.isArray(ct.crimeScene.alibiJailedIds)) ct.crimeScene.alibiJailedIds = cs.alibiJailedIds;
          world.crimeScenes[i] = ct.crimeScene;
        }
      }
    }
    if (Array.isArray(world.activeCases)) {
      for (let ci = 0; ci < world.activeCases.length; ci++) {
        const ac = world.activeCases[ci];
        if (ac && !Array.isArray(ac.alibiJailedIds)) ac.alibiJailedIds = [];
      }
    }

    // Validate mid-escort arrest link symmetry (prevent orphaned locks after load)
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o) continue;
      if (o.detainedById > 0) {
        const esc = npcs[o.detainedById - 1];
        if (!o.alive || o.isImprisoned || o.isOffMap || !esc || !esc.alive || esc.isOffMap || esc.escortPrisonerId !== o.id) {
          o.detainedById = 0;
          o._escortTicks = 0;
        }
      }
      if (o.escortPrisonerId > 0) {
        const pr = npcs[o.escortPrisonerId - 1];
        if (!o.alive || o.isOffMap || !pr || !pr.alive || pr.isImprisoned || pr.isOffMap) {
          o.escortPrisonerId = 0;
          o._escortTicks = 0;
        }
      }
    }

    world._generatingMap = false;
    world.rebuildTileRegistries();
    world._landCompDirty = true;
    if (world.recalculateLandConnectivity) world.recalculateLandConnectivity();
    world.recalculateRooms();
    if (world.ensureEstateConnectivity) world.ensureEstateConnectivity(0);
    if (world.reconcileNorthWallHearths) world.reconcileNorthWallHearths(npcs);
    if (world.backfillResidentialBeds) world.backfillResidentialBeds(npcs);
    world.lightDirty = true;
    world.recalculateLightGrid();
    world.refreshEcoCounts();
    world.refreshEstateResidentCache(npcs);
    if (world.refreshDerelictEstateCount) world.refreshDerelictEstateCount();
    if (world.rebuildSeasonalDecorGrid) world.rebuildSeasonalDecorGrid();
    if (world.pruneOrphanedPlayerProps) world.pruneOrphanedPlayerProps(npcs);
    if (world.pruneConstructionJobs) world.pruneConstructionJobs(npcs);
    // v2.9.3: Infer institutional memory on legacy saves that already have established Smithies or Apothecary desks
    if (world.establishedInstitutions) {
      const ei = world.establishedInstitutions;
      if (!ei.blacksmith && ((world._bloomeries && world._bloomeries.length > 0) || (world._anvils && world._anvils.length > 0) || (world._forgeLedgers && world._forgeLedgers.length > 0))) {
        ei.blacksmith = true;
        if (!ei.blacksmithEstablishedDay) ei.blacksmithEstablishedDay = world.day || 1;
      }
      if (!ei.alchemist && ((world._alembics && world._alembics.length > 0) || (world._alchemyLedgers && world._alchemyLedgers.length > 0))) {
        ei.alchemist = true;
        if (!ei.alchemistEstablishedDay) ei.alchemistEstablishedDay = world.day || 1;
      }
    }
    world.funAuraDirty = true;
    if (world.recomputeFunAuraGrid) world.recomputeFunAuraGrid();
    world.terrainDirty = true;
    world._vipCacheTick = -1;
    world._specCovTick = -1;

    return { world, npcs, meta: data.meta || {} };
  }

  function resolveStorage(storage) {
    if (storage) return storage;
    try {
      return (typeof localStorage !== 'undefined' && localStorage) ? localStorage : null;
    } catch (_) {
      return null;
    }
  }

  function normalizeMetaEntry(raw, fallbackSlotId = 'autosave', fallbackSavedAt = 0) {
    if (!raw || typeof raw !== 'object') return null;
    const src = (raw.format === SAVE_FORMAT && raw.meta && typeof raw.meta === 'object') ? raw.meta : raw;
    const year = Number(src.year);
    const day = Number(src.day);
    const pop = Number(src.pop);
    const season = (typeof src.season === 'string') ? src.season.trim() : '';
    if (!Number.isFinite(year) || year < 1) return null;
    if (!Number.isFinite(day) || day < 1) return null;
    if (!Number.isFinite(pop) || pop < 0) return null;
    if (!season) return null;
    const estatesNum = Number(src.estates);
    const savedAtNum = Number(raw.savedAt || src.savedAt || fallbackSavedAt);
    return {
      slotId: String(raw.slotId || src.slotId || fallbackSlotId || 'autosave'),
      savedAt: Number.isFinite(savedAtNum) && savedAtNum > 0 ? savedAtNum : Date.now(),
      year: year | 0,
      season,
      day: day | 0,
      pop: Math.max(0, pop | 0),
      estates: (Number.isFinite(estatesNum) && estatesNum >= 0) ? (estatesNum | 0) : 0,
      label: String(src.label || ''),
      version: String(src.version || raw.buildVersion || Sim.BUILD_VERSION || 'v2.4.2')
    };
  }

  function writeLatestMeta(slotId, savedAt, meta, storage = null) {
    const store = resolveStorage(storage);
    if (!store || typeof store.setItem !== 'function') return false;
    const norm = normalizeMetaEntry(meta, slotId, savedAt);
    if (!norm) return false;
    norm.slotId = String(slotId || norm.slotId || 'autosave');
    norm.savedAt = (Number.isFinite(Number(savedAt)) && Number(savedAt) > 0) ? Number(savedAt) : norm.savedAt;
    try {
      store.setItem(LATEST_META_KEY, JSON.stringify(norm));
      return true;
    } catch (_) {
      return false;
    }
  }

  function peekMetadata(storage = null) {
    const store = resolveStorage(storage);
    if (!store || typeof store.getItem !== 'function') return null;
    let raw = null;
    try {
      raw = store.getItem(LATEST_META_KEY);
    } catch (_) {
      return null;
    }
    if (!raw || typeof raw !== 'string') return null;
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      return null;
    }
    if (!parsed || typeof parsed !== 'object') return null;
    return normalizeMetaEntry(parsed);
  }

  function clearLatestMeta(storage = null) {
    const store = resolveStorage(storage);
    if (!store || typeof store.removeItem !== 'function') return false;
    try {
      store.removeItem(LATEST_META_KEY);
      return true;
    } catch (_) {
      return false;
    }
  }

  // --- IndexedDB Storage (1 Rolling Midnight Auto-Save + 3 Manual Slots) ---

  function openDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'slotId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    });
  }

  async function saveToSlot(slotId, world, npcs, label = '') {
    const payload = serialize(world, npcs, label);
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record = { slotId, savedAt: payload.savedAt, meta: payload.meta, payload };
      const req = store.put(record);
      req.onsuccess = () => {
        writeLatestMeta(slotId, payload.savedAt, payload.meta);
        resolve(record.meta);
      };
      req.onerror = () => reject(req.error || new Error('Failed to write save slot'));
      tx.oncomplete = () => db.close();
    });
  }

  async function loadFromSlot(slotId) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(slotId);
      req.onsuccess = () => resolve(req.result ? req.result.payload : null);
      req.onerror = () => reject(req.error || new Error('Failed to read save slot'));
      tx.oncomplete = () => db.close();
    });
  }

  async function listSlots() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const map = {};
        const rows = req.result || [];
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          map[r.slotId] = { slotId: r.slotId, savedAt: r.savedAt, meta: r.meta };
        }
        resolve(map);
      };
      req.onerror = () => reject(req.error || new Error('Failed to list save slots'));
      tx.oncomplete = () => db.close();
    });
  }

  async function deleteSlot(slotId) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(slotId);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error || new Error('Failed to delete save slot'));
      tx.oncomplete = () => db.close();
    });
    const cur = peekMetadata();
    if (cur && cur.slotId === slotId) {
      try {
        const slots = await listSlots();
        let best = null;
        for (const k in slots) {
          const row = slots[k];
          if (row && row.meta && (!best || (row.savedAt || 0) > (best.savedAt || 0))) {
            best = row;
          }
        }
        if (best) writeLatestMeta(best.slotId, best.savedAt, best.meta);
        else clearLatestMeta();
      } catch (_) {
        clearLatestMeta();
      }
    }
    return true;
  }

  function exportToJsonFile(world, npcs, filename = '') {
    const payload = serialize(world, npcs, 'Exported Save');
    const json = JSON.stringify(payload);
    const name = filename || `emergent_sim_Y${world.year || 1}_${world.season || 'Spring'}_D${world.day || 1}.json`;
    if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return json;
  }

  function parseImportedJson(text) {
    const obj = JSON.parse(text);
    if (!obj || obj.format !== SAVE_FORMAT || !obj.world || !Array.isArray(obj.npcs)) {
      throw new Error('Not a valid Emergent Society Sim .json save file.');
    }
    return obj;
  }

  Sim.Save = {
    SAVE_FORMAT,
    SCHEMA_VERSION,
    LATEST_META_KEY,
    encodeTypedArray,
    decodeTypedArray,
    serialize,
    deserialize,
    writeLatestMeta,
    peekMetadata,
    clearLatestMeta,
    saveToSlot,
    loadFromSlot,
    listSlots,
    deleteSlot,
    exportToJsonFile,
    parseImportedJson
  };
})();
