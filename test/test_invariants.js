#!/usr/bin/env node
'use strict';

// Automated Simulation Invariant Checker (read-only diagnostic against v2.9.4+)
// Usage:
//   node test/test_invariants.js
//   node test/test_invariants.js --seeds=101,202,303 --ticks=15000 --sample=200

const loadSim = require('./load_sim');

function parseArg(name, fallback) {
  const prefix = `--${name}=`;
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a.startsWith(prefix)) return a.slice(prefix.length);
  }
  return fallback;
}

const SEEDS = parseArg('seeds', '101,202,303')
  .split(',')
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isFinite(n));
const TOTAL_TICKS = Math.max(200, Number(parseArg('ticks', '15000')) || 15000);
const SAMPLE_STEP = Math.max(10, Number(parseArg('sample', '200')) || 200);
const STUCK_LIMIT = 300;
const BARK_WINDOW = 600;
const BARK_MIN_SPEAKERS = 5; // flag when > 4 distinct villagers repeat the exact same non-generic bark

const GENERIC_BARK_PATTERNS = [
  /^(brr+|so cold|freezing|chilly|can'?t feel my toes|need a fire|warming up)/i,
  /^(hungry|starving|need food|stomach|sandwich|berry|berries|lunch|dinner|eat)/i,
  /^(sleepy|tired|yawn|bedtime|exhausted|need sleep|calling it a night)/i,
  /^(rain|soaked|storm|snow|wind|muddy|drizzle|sideways rain|nice weather|sunny)/i,
  /^(hello|hey|morning|evening|goodnight|nice day|how'?s it going|cheers|thanks|hmm+|sigh)/i,
  /^(working|building|hauling|chopping|foraging|mining|back is gonna hate me|sturdy enough)/i,
  /^Casting ballot:/i,
  /Carved a sturdy wooden club/i,
  /Hafted a sharp stone axe/i,
  /Staking out a wood cottage/i,
  /Resources across the river/i,
  /Bridge is done/i,
  /Made it across the water/i,
  /Got a fire going/i,
  /Our wood cottage is roofed/i,
  /Stores are full and the house is warm/i,
  /Autumn breeze/i,
  /Your words bring peace/i,
  /Need some excitement/i,
  /Someone start a rumor/i,
  /Quiet enough to hear/i,
  /Water rots wood/i,
  /berries rotted/i,
  /berry went moldy/i
];

function isGenericBark(text) {
  const s = String(text || '').trim();
  if (!s || s.length < 10) return true;
  for (let i = 0; i < GENERIC_BARK_PATTERNS.length; i++) {
    if (GENERIC_BARK_PATTERNS[i].test(s)) return true;
  }
  return false;
}

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function nextRand() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isTileLocked(world, x, y) {
  if (!world || !world.inBounds(x, y)) return false;
  const t = world.grid[y][x];
  if (t && t.frontierLocked) return true;
  if (world.isTileFrontierLocked && world.isTileFrontierLocked(x, y)) return true;
  return false;
}

function makeRecorder() {
  const byCategory = new Map();
  const byKey = new Map();

  function record(category, key, seed, tick, entity, coords, detail) {
    const fullKey = `${category}|${seed}|${key}`;
    let rec = byKey.get(fullKey);
    if (rec) {
      rec.lastTick = tick;
      rec.occurrences++;
      rec.detail = detail;
      return;
    }
    rec = { category, seed, firstTick: tick, lastTick: tick, occurrences: 1, entity, coords, detail };
    byKey.set(fullKey, rec);
    let list = byCategory.get(category);
    if (!list) {
      list = [];
      byCategory.set(category, list);
    }
    list.push(rec);
  }

  return { byCategory, byKey, record, totalDistinct: () => byKey.size };
}

const { Sim } = loadSim.loadIntoGlobal({ headless: true });

function runSeed(seed, recorder) {
  const prevRand = Math.random;
  Math.random = createMulberry32(seed);
  const origSay = Sim.NPC.prototype.say;
  const barkWindow = [];
  const barkFlaggedAt = new Map();
  let engineErrs = 0;
  let loopWarns = 0;
  let pathWarns = 0;

  try {
    if (Sim._stampGrid) {
      Sim._stampGrid.fill(0);
      Sim._stampId = 1;
    }
    if (Sim.DVR && Sim.DVR.reset) Sim.DVR.reset();
    if (Sim.resetCustomNames) Sim.resetCustomNames();

    const cfg = Sim.CONFIG;
    const T = cfg.TILES;
    const world = new Sim.World(null, { mapArchetype: 'classic_valley' });
    const npcs = [];
    world._npcsRef = npcs;
    if (Sim.Logger && Sim.Logger.reset) Sim.Logger.reset(world);

    const origLog = world.log;
    world.setChronicleListener((ev) => {
      if (!ev || !ev.text) return;
      if (/ENGINE ERROR/i.test(ev.text)) engineErrs++;
    });

    // Track NPC barks via test-only wrapper (zero src/ edits)
    Sim.NPC.prototype.say = function wrappedSay(text, tone, force, statusText) {
      if (text && typeof text === 'string' && world && this.alive) {
        barkWindow.push({ tick: world.tickCount, npcId: this.id, npcName: this.name, text });
      }
      return origSay.apply(this, arguments);
    };

    const mainCastCount = cfg.MAIN_CAST_INITIAL || 12;
    const targetInitial = cfg.INITIAL_NPCS || 26;
    const spawnSpots = world.pickFoundingSpawnTiles ? world.pickFoundingSpawnTiles(targetInitial) : [];
    for (let si = 0; si < spawnSpots.length && npcs.length < targetInitial; si++) {
      const sp = spawnSpots[si];
      const wantGender = (npcs.length % 2 === 0) ? 'F' : 'M';
      const pickedName = Sim.pickUniqueName
        ? Sim.pickUniqueName(npcs, world, { isFounderOrMigrant: true, gender: wantGender })
        : cfg.NAMES[npcs.length % cfg.NAMES.length];
      const isFemale = (Sim.Appearances && Sim.Appearances.getGenderForName)
        ? (Sim.Appearances.getGenderForName(pickedName) === 'F' ? 1 : 0)
        : (wantGender === 'F' ? 1 : 0);
      const isCommonfolk = npcs.length >= mainCastCount;
      npcs.push(new Sim.NPC(npcs.length + 1, pickedName, sp.x, sp.y, isCommonfolk ? { isCommonfolk: true, isFemale } : { isFemale }));
    }
    if (world.seedInitialAcquaintanceJitter) world.seedInitialAcquaintanceJitter(npcs);
    if (Sim.balanceMainCastFounders) Sim.balanceMainCastFounders(world, npcs, Math.min(mainCastCount, npcs.length));
    if (Sim.ensureStartingFestiveCommonfolk) Sim.ensureStartingFestiveCommonfolk(npcs);

    const uniqueStationDefs = [
      { key: 'CASE_LEDGER', tile: T.CASE_LEDGER, ownerField: 'ledgerOwnerId' },
      { key: 'FORGE_LEDGER', tile: T.FORGE_LEDGER, ownerField: 'forgeOwnerId' },
      { key: 'ALCHEMY_LEDGER', tile: T.ALCHEMY_LEDGER, ownerField: 'alchemyOwnerId' },
      { key: 'SEED_LEDGER', tile: T.SEED_LEDGER, ownerField: 'ledgerOwnerId' },
      { key: 'BLOOMERY', tile: T.BLOOMERY, ownerField: 'forgeOwnerId' },
      { key: 'ANVIL', tile: T.ANVIL, ownerField: 'forgeOwnerId' },
      { key: 'ALEMBIC', tile: T.ALEMBIC, ownerField: 'alchemyOwnerId' },
      { key: 'MORGUE_SLAB', tile: T.MORGUE_SLAB, ownerField: 'morgueOwnerId' },
      { key: 'GRANITE_FOUNDRY', tile: T.GRANITE_FOUNDRY, ownerField: 'forgeOwnerId' }
    ].filter((d) => Boolean(d.tile));

    const custodyForbiddenIds = new Set(
      [
        T.SEED_LEDGER, T.CASE_LEDGER, T.FORGE_LEDGER, T.ALCHEMY_LEDGER,
        T.BLOOMERY, T.ANVIL, T.ARMORY_RACK, T.ALEMBIC, T.APOTHECARY_SHELF,
        T.MORGUE_SLAB, T.GRANITE_FOUNDRY
      ].filter(Boolean).map((t) => t.id)
    );

    const stuckState = new Map();
    const npcById = new Map();
    const t0 = process.hrtime.bigint();

    // v2.9.6c: [STARTING_RESOURCES] (Tick 0) — verify >= 12 accessible stone tiles inside unlocked starter quadrant
    {
      const ub = world.unlockedBounds || { minX: 0, minY: 0, maxX: world.w, maxY: world.h };
      const comp = world.landCompGrid;
      const ug = world.unlockedTileGrid;
      const spawnComp = (comp && world.inBounds(world.spawnAnchorX, world.spawnAnchorY) && comp[world.spawnAnchorY * world.w + world.spawnAnchorX] > 0)
        ? comp[world.spawnAnchorY * world.w + world.spawnAnchorX]
        : (world._primaryLandComp || 1);
      let accessibleStone = 0;
      const x0B = Math.max(0, ub.minX | 0);
      const y0B = Math.max(0, ub.minY | 0);
      const x1B = Math.min(world.w, ub.maxX | 0);
      const y1B = Math.min(world.h, ub.maxY | 0);
      for (let y = y0B; y < y1B; y++) {
        const row = world.grid[y];
        if (!row) continue;
        for (let x = x0B; x < x1B; x++) {
          const t = row[x];
          if (!t || t.frontierLocked || t.type !== T.STONE_NODE) continue;
          if (ug && ug[y * world.w + x] === 0) continue;
          let adjOk = false;
          for (let d = 0; d < 4; d++) {
            const nx = d === 0 ? x + 1 : (d === 1 ? x - 1 : x);
            const ny = d === 2 ? y + 1 : (d === 3 ? y - 1 : y);
            if (!world.inBounds(nx, ny)) continue;
            const nIdx = ny * world.w + nx;
            const nt = world.grid[ny][nx];
            if (!nt || nt.frontierLocked || (ug && ug[nIdx] === 0)) continue;
            if (nt.type && nt.type.walkable && (!comp || comp[nIdx] === spawnComp)) {
              adjOk = true;
              break;
            }
          }
          if (adjOk) accessibleStone++;
        }
      }
      if (accessibleStone < 12) {
        recorder.record(
          'STARTING_RESOURCES', 'stone_low', seed, 0, 'world_gen', '(starter)',
          `only ${accessibleStone} accessible stone tiles in unlocked starter quadrant (need >= 12)`
        );
      }
    }

    let stoneAxeAchieved = false;
    let toolProgressionChecked = false;
    let townHallStakeKey = '';
    function hasCraftedTool() {
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n || !n.alive || n.isExiled) continue;
        if (n.getStage && n.getStage() === 'Child') continue;
        if (n.tool === 'stone_axe' || n.tool === 'iron_axe' || n.tool === 'iron_blade') return true;
      }
      return false;
    }

    function checkSample(tick) {
      npcById.clear();
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (n) npcById.set(n.id, n);
      }
      const isValidOwner = (id) => {
        if (!id || id <= 0) return true;
        const o = npcById.get(id);
        return Boolean(o && o.alive && !o.isExiled);
      };
      const ownerStatus = (id) => {
        const o = npcById.get(id);
        if (!o) return `missing(id=${id})`;
        if (!o.alive) return `dead(${o.name}#${id})`;
        if (o.isExiled) return `exiled(${o.name}#${id})`;
        return `${o.name}#${id}`;
      };

      const stationHits = new Map();
      const cratesByEstate = new Map();
      const outdoorCampfires = [];
      const craftCampfires = [];

      for (let y = 0; y < world.h; y++) {
        const row = world.grid[y];
        const rowOff = y * world.w;
        for (let x = 0; x < world.w; x++) {
          const t = row[x];
          if (!t || !t.type) continue;
          const idx = rowOff + x;
          const tid = t.type.id;

          // 1a. Unique specialist stations
          for (let si = 0; si < uniqueStationDefs.length; si++) {
            const def = uniqueStationDefs[si];
            if (tid === def.tile.id) {
              let arr = stationHits.get(def.key);
              if (!arr) { arr = []; stationHits.set(def.key, arr); }
              arr.push({ x, y, ownerId: t[def.ownerField] || 0 });
            }
          }

          // 1b. Wood crate cap per estate
          if (T.WOOD_CRATE && tid === T.WOOD_CRATE.id) {
            let eid = (world.structureEstateGrid && world.structureEstateGrid[idx]) || 0;
            if (!eid && t.roomId > 0 && world.getEstateIdForRoom) eid = world.getEstateIdForRoom(t.roomId) || 0;
            if (eid > 0) {
              let info = cratesByEstate.get(eid);
              if (!info) { info = { total: 0, empty: 0, coords: [] }; cratesByEstate.set(eid, info); }
              info.total++;
              const used = world.getStorageUsed && t.storage ? world.getStorageUsed(t.storage) : (t.storage ? (t.storage.berries || 0) + (t.storage.wood || 0) + (t.storage.stone || 0) : 0);
              if (used <= 0) info.empty++;
              if (info.coords.length < 6) info.coords.push(`(${x},${y})`);
            }
          }

          // 1c. Outdoor campfires
          if (T.CAMPFIRE && tid === T.CAMPFIRE.id && !t.isIndoors) {
            const pos = { x, y };
            outdoorCampfires.push(pos);
            if (world.zoneGrid && world.zoneGrid[idx] === 3) craftCampfires.push(pos);
          }

          // 2a. Tile ownership integrity
          const ownerChecks = [
            ['ledgerOwnerId', t.ledgerOwnerId],
            ['forgeOwnerId', t.forgeOwnerId],
            ['alchemyOwnerId', t.alchemyOwnerId],
            ['morgueOwnerId', t.morgueOwnerId],
            ['armoryOwnerId', t.armoryOwnerId],
            ['armory.ownerId', t.armory && t.armory.ownerId],
            ['apothecary.ownerId', t.apothecary && t.apothecary.ownerId],
            ['bedOwnerId', t.bedOwnerId],
            ['storage.ownerId', t.storage && t.storage.ownerId],
            ['fishTrap.ownerId', t.fishTrap && t.fishTrap.ownerId]
          ];
          for (let oi = 0; oi < ownerChecks.length; oi++) {
            const [field, oid] = ownerChecks[oi];
            if (oid > 0 && !isValidOwner(oid)) {
              recorder.record(
                'STALE_OWNERSHIP',
                `tile:${field}:${x},${y}:${oid}`,
                seed, tick, `${t.type.name} (${field})`, `(${x},${y})`,
                `owned by ${ownerStatus(oid)}`
              );
            }
          }

          // 3d. Custody cell contamination
          if (t.roomId > 0 && custodyForbiddenIds.has(tid) && world.isCustodyRoom && world.isCustodyRoom(t.roomId)) {
            recorder.record(
              'CUSTODY_CONTAMINATION',
              `${t.type.name}:${x},${y}`,
              seed, tick, t.type.name, `(${x},${y})`,
              `placed inside custody room #${t.roomId}`
            );
          }
        }
      }

      // Evaluate 1a unique specialist desks
      for (const [key, list] of stationHits.entries()) {
        if (list.length > 1) {
          const coords = list.map((p) => `(${p.x},${p.y})#${p.ownerId}`).join(', ');
          recorder.record(
            'UNIQUE_WORKSTATION',
            `town:${key}`,
            seed, tick, key, coords,
            `town has ${list.length} ${key} tiles (max 1)`
          );
        }
        const byOwner = new Map();
        for (let i = 0; i < list.length; i++) {
          const oid = list[i].ownerId;
          if (oid > 0) byOwner.set(oid, (byOwner.get(oid) || 0) + 1);
        }
        for (const [oid, cnt] of byOwner.entries()) {
          if (cnt > 1) {
            recorder.record(
              'UNIQUE_WORKSTATION',
              `owner:${key}:${oid}`,
              seed, tick, `${key} owner=${ownerStatus(oid)}`, list.map((p) => `(${p.x},${p.y})`).join(', '),
              `single owner holds ${cnt} ${key} tiles`
            );
          }
        }
      }

      // Evaluate 1b crate cap
      for (const [eid, info] of cratesByEstate.entries()) {
        if (info.total > 3) {
          const estName = world.getEstateDisplayName ? world.getEstateDisplayName(eid) : `Estate #${eid}`;
          recorder.record(
            'CRATE_CAP',
            `estate:${eid}`,
            seed, tick, `${estName} (Estate #${eid})`, info.coords.join(', '),
            `${info.total} wood crates (${info.empty} empty, max 3)`
          );
        }
      }

      // Evaluate 1c campfire density
      if (craftCampfires.length > 2) {
        recorder.record(
          'CAMPFIRE_DENSITY',
          'craft_zone',
          seed, tick, 'Craft Zone', craftCampfires.slice(0, 6).map((p) => `(${p.x},${p.y})`).join(', '),
          `${craftCampfires.length} outdoor campfires in Craft zone (max 2)`
        );
      }
      const seenCluster = new Set();
      for (let i = 0; i < outdoorCampfires.length; i++) {
        const a = outdoorCampfires[i];
        const cluster = [];
        for (let j = 0; j < outdoorCampfires.length; j++) {
          const b = outdoorCampfires[j];
          if (b.x >= a.x && b.x < a.x + 10 && b.y >= a.y && b.y < a.y + 10) cluster.push(b);
        }
        if (cluster.length > 2) {
          const sig = `${Math.floor(a.x / 5)},${Math.floor(a.y / 5)}`;
          if (seenCluster.has(sig)) continue;
          seenCluster.add(sig);
          recorder.record(
            'CAMPFIRE_DENSITY',
            `box10:${sig}`,
            seed, tick, '10x10 Outdoor Area', cluster.map((p) => `(${p.x},${p.y})`).join(', '),
            `${cluster.length} outdoor campfires in 10x10 window (max 2)`
          );
        }
      }

      // 2a. Estate ownership & civic post integrity
      if (Array.isArray(world.estates)) {
        for (let ei = 0; ei < world.estates.length; ei++) {
          const est = world.estates[ei];
          if (!est || est.isVacant) continue;
          const eName = world.getEstateDisplayName ? world.getEstateDisplayName(est.id) : `Estate #${est.id}`;
          if (est.ownerId > 0 && !isValidOwner(est.ownerId)) {
            recorder.record(
              'STALE_OWNERSHIP',
              `est:${est.id}:owner:${est.ownerId}`,
              seed, tick, `${eName} (ownerId)`, `(${est.cx || 0},${est.cy || 0})`,
              `owned by ${ownerStatus(est.ownerId)}`
            );
          }
          if (Array.isArray(est.owners)) {
            for (let oi = 0; oi < est.owners.length; oi++) {
              const oid = est.owners[oi];
              if (oid > 0 && !isValidOwner(oid)) {
                recorder.record(
                  'STALE_OWNERSHIP',
                  `est:${est.id}:owners:${oid}`,
                  seed, tick, `${eName} (owners[])`, `(${est.cx || 0},${est.cy || 0})`,
                  `lists ${ownerStatus(oid)}`
                );
              }
            }
          }
          if (est.pendingHeirId > 0 && !isValidOwner(est.pendingHeirId)) {
            recorder.record(
              'STALE_OWNERSHIP',
              `est:${est.id}:heir:${est.pendingHeirId}`,
              seed, tick, `${eName} (pendingHeirId)`, `(${est.cx || 0},${est.cy || 0})`,
              `pending heir is ${ownerStatus(est.pendingHeirId)}`
            );
          }
        }
      }
      if (world.council) {
        for (const roleKey of ['reeveId', 'wardenId', 'stewardId']) {
          const oid = world.council[roleKey] || 0;
          if (oid > 0 && !isValidOwner(oid)) {
            recorder.record(
              'STALE_OWNERSHIP',
              `council:${roleKey}:${oid}`,
              seed, tick, `Council.${roleKey}`, '(town)',
              `held by ${ownerStatus(oid)}`
            );
          }
        }
      }
      if (world.tavern && world.tavern.keeperId > 0 && !isValidOwner(world.tavern.keeperId)) {
        recorder.record(
          'STALE_OWNERSHIP',
          `tavern:keeper:${world.tavern.keeperId}`,
          seed, tick, 'Tavern.keeperId', `(${world.tavern.doorX || 0},${world.tavern.doorY || 0})`,
          `held by ${ownerStatus(world.tavern.keeperId)}`
        );
      }

      // 1d. Singleton civic Town Hall check (completed + active + unenclosed shells)
      let completedMoot = 0;
      if (Array.isArray(world.estates)) {
        for (let ei = 0; ei < world.estates.length; ei++) {
          const est = world.estates[ei];
          if (est && est.isMootHall) completedMoot++;
        }
      }
      const activeMootProj = (world.mootHallProject && world.mootEstateId <= 0) ? 1 : 0;
      if (activeMootProj) {
        const curKey = `${world.mootHallProject.x0},${world.mootHallProject.y0}`;
        if (townHallStakeKey && townHallStakeKey !== curKey && !world.mootHall) {
          recorder.record(
            'SINGLETON_CIVIC',
            `moot_restake:${curKey}`,
            seed, tick, 'Town Hall', `(${curKey})`,
            `duplicate Town Hall stake while prior stake (${townHallStakeKey}) never completed`
          );
        }
        townHallStakeKey = curKey;
      }
      let looseMootShells = 0;
      const mh = world.mootHall;
      const mp = world.mootHallProject;
      const inBox = (b, bx, by) => Boolean(b && bx >= b.x0 && bx < b.x0 + b.w && by >= b.y0 && by < b.y0 + b.h);
      const looseSeen = [];
      for (let y = 0; y < world.h; y++) {
        const row = world.grid[y];
        for (let x = 0; x < world.w; x++) {
          const t = row[x];
          if (!t || t.isIndoors || !t.type) continue;
          if (t.type !== T.COUNCIL_DAIS && t.type !== T.BALLOT_URN) continue;
          if (inBox(mh, x, y) || inBox(mp, x, y)) continue;
          let nearExisting = false;
          for (let li = 0; li < looseSeen.length; li++) {
            if (Math.abs(looseSeen[li][0] - x) <= 12 && Math.abs(looseSeen[li][1] - y) <= 8) { nearExisting = true; break; }
          }
          if (!nearExisting) {
            looseSeen.push([x, y]);
            looseMootShells++;
          }
        }
      }
      const townHallCount = completedMoot + activeMootProj + looseMootShells;
      if (townHallCount > 1) {
        recorder.record(
          'SINGLETON_CIVIC',
          `moot_count:${townHallCount}`,
          seed, tick, 'Town Hall', `(completed=${completedMoot},active=${activeMootProj},loose=${looseMootShells})`,
          `expected townHallCount <= 1, got ${townHallCount}`
        );
      }

      // 2b + 3a. NPC exile calling & frontier leakage
      const checkProjectBounds = (label, proj) => {
        if (!proj) return;
        const x0 = proj.x0 ?? proj.x;
        const y0 = proj.y0 ?? proj.y;
        const pw = proj.w || 1;
        const ph = proj.h || 1;
        if (typeof x0 !== 'number' || typeof y0 !== 'number') return;
        for (let py = y0; py < y0 + ph; py++) {
          for (let px = x0; px < x0 + pw; px++) {
            if (isTileLocked(world, px, py)) {
              recorder.record(
                'FRONTIER_LEAK',
                `proj:${label}:${x0},${y0}`,
                seed, tick, label, `(${px},${py})`,
                `planned building footprint enters locked Frontier chunk`
              );
              return;
            }
          }
        }
      };

      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n || !n.alive) continue;
        if (n.isExiled && n.calling !== 'Drifter') {
          recorder.record(
            'EXILE_CALLING',
            `npc:${n.id}:${n.calling}`,
            seed, tick, `${n.name}#${n.id}`, `(${n.x},${n.y})`,
            `exiled NPC still has calling='${n.calling}' (expected 'Drifter')`
          );
        }
        if (!n.isOffMap && !n._inOutlands && !n.inLodging && isTileLocked(world, n.x, n.y)) {
          recorder.record(
            'FRONTIER_LEAK',
            `npc:${n.id}`,
            seed, tick, `${n.name}#${n.id}`, `(${n.x},${n.y})`,
            `living NPC inside locked Frontier chunk (action='${n.action}')`
          );
        }
        if (n.homeProject) checkProjectBounds(`homeProject:${n.name}#${n.id}`, n.homeProject);
      }

      checkProjectBounds('mootHallProject', world.mootHallProject);
      checkProjectBounds('tavernProject', world.tavernProject);
      checkProjectBounds('gaolProject', world.gaolProject);
      checkProjectBounds('boardingHallProject', world.boardingHallProject);
      if (Array.isArray(world.industrialWorkshops)) {
        for (let wi = 0; wi < world.industrialWorkshops.length; wi++) {
          const ws = world.industrialWorkshops[wi];
          if (ws) checkProjectBounds(`industrialWorkshop:${ws.kind || ws.id}`, ws);
        }
      }

      // 3a + 3b. Wildlife frontier leakage & corner clustering
      const liveWildlife = [];
      if (Array.isArray(world.wildlife)) {
        for (let i = 0; i < world.wildlife.length; i++) {
          const a = world.wildlife[i];
          if (!a || !a.active) continue;
          const ax = Math.round(a.x);
          const ay = Math.round(a.y);
          liveWildlife.push({ kind: a.kind || 'animal', id: a.id || i, x: ax, y: ay });
          if (isTileLocked(world, ax, ay)) {
            recorder.record(
              'FRONTIER_LEAK',
              `wildlife:${a.id || i}`,
              seed, tick, `Wildlife ${a.kind || 'animal'}#${a.id || i}`, `(${ax},${ay})`,
              `live animal inside locked Frontier chunk`
            );
          }
        }
      }
      if (liveWildlife.length >= 3) {
        const ub = world.unlockedBounds || { minX: 0, minY: 0, maxX: world.w, maxY: world.h };
        const corners = [
          { name: 'NW', x: ub.minX, y: ub.minY },
          { name: 'NE', x: ub.maxX - 1, y: ub.minY },
          { name: 'SW', x: ub.minX, y: ub.maxY - 1 },
          { name: 'SE', x: ub.maxX - 1, y: ub.maxY - 1 }
        ];
        for (let ci = 0; ci < corners.length; ci++) {
          const c = corners[ci];
          const near = [];
          for (let wi = 0; wi < liveWildlife.length; wi++) {
            const w = liveWildlife[wi];
            if (Math.max(Math.abs(w.x - c.x), Math.abs(w.y - c.y)) <= 12) near.push(w);
          }
          if (near.length / liveWildlife.length > 0.60) {
            recorder.record(
              'WILDLIFE_CORNER',
              `corner:${c.name}`,
              seed, tick, `Corner ${c.name} (${c.x},${c.y})`, near.slice(0, 6).map((w) => `(${w.x},${w.y})`).join(', '),
              `${near.length}/${liveWildlife.length} (${Math.round((near.length / liveWildlife.length) * 100)}%) live wildlife within 12 tiles of corner`
            );
          }
        }
      }
    }

    function checkStuckAndBarks(tick) {
      // 3c. Continuous per-tick Stuck NPC tracking
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n || !n.alive || n.isOffMap || n._inOutlands || n.inLodging) {
          if (n) stuckState.delete(n.id);
          continue;
        }
        const act = String(n.action || '');
        const legitStationary = Boolean(
          n.isSleeping ||
          n.isImprisoned ||
          n.inPillory ||
          (n.entPropId || 0) > 0 ||
          (n._benchRestUntil || 0) > tick ||
          /bench|sleeping|imprisoned|pillory|relaxing|unwinding|resting|dead|dry indoors while it rains|courting|leading hearth gathering|tending river groves|preparing herbal poultices|preparing burial grounds|learning from|keeping vigil at the cemetery|guarding mead hall interior|splitting hearth timber at woodyard|decompressing by home hearth|tending smokehouse & rations|inscribing notes at alchemy desk/i.test(act)
        );
        if (legitStationary) {
          stuckState.delete(n.id);
          continue;
        }
        let st = stuckState.get(n.id);
        if (!st || st.x !== n.x || st.y !== n.y || st.action !== act) {
          stuckState.set(n.id, { x: n.x, y: n.y, action: act, streak: 1, flagged: false });
          continue;
        }
        st.streak++;
        if (st.streak > STUCK_LIMIT) {
          st.flagged = true;
          recorder.record(
            'STUCK_NPC',
            `npc:${n.id}:${n.x},${n.y}:${act}`,
            seed, tick, `${n.name}#${n.id}`, `(${n.x},${n.y})`,
            `stationary ${st.streak} ticks on action='${act}'`
          );
        }
      }

      // 4. Bark / Gossip spam check (rolling 600-tick window)
      const cutoff = tick - BARK_WINDOW;
      let prune = 0;
      while (prune < barkWindow.length && barkWindow[prune].tick < cutoff) prune++;
      if (prune > 0) barkWindow.splice(0, prune);

      if (tick % 20 === 0 && barkWindow.length >= BARK_MIN_SPEAKERS) {
        const speakersByText = new Map();
        for (let i = 0; i < barkWindow.length; i++) {
          const b = barkWindow[i];
          if (isGenericBark(b.text)) continue;
          let set = speakersByText.get(b.text);
          if (!set) { set = new Set(); speakersByText.set(b.text, set); }
          set.add(b.npcId);
        }
        for (const [text, set] of speakersByText.entries()) {
          if (set.size >= BARK_MIN_SPEAKERS) {
            const last = barkFlaggedAt.get(text) || -9999;
            if (tick - last >= 200) {
              barkFlaggedAt.set(text, tick);
              recorder.record(
                'BARK_SPAM',
                `bark:${text.slice(0, 60)}`,
                seed, tick, `${set.size} villagers`, '(window 600t)',
                `"${text}"`
              );
            }
          }
        }
      }
    }

    for (let t = 1; t <= TOTAL_TICKS; t++) {
      try {
        world.step();
        for (let i = 0; i < npcs.length; i++) {
          npcs[i].step(world, npcs, origLog);
        }
      } catch (err) {
        engineErrs++;
        recorder.record(
          'ENGINE_ERROR',
          `err:${String(err && err.message || err).slice(0, 60)}`,
          seed, t, 'engine', '(step)',
          String(err && err.message || err)
        );
      }
      checkStuckAndBarks(t);
      if (!stoneAxeAchieved && t >= 200 && t % 200 === 0 && hasCraftedTool()) {
        stoneAxeAchieved = true;
      }
      if (t === 4000) {
        if (!stoneAxeAchieved && hasCraftedTool()) stoneAxeAchieved = true;
        toolProgressionChecked = true;
        if (!stoneAxeAchieved) {
          recorder.record(
            'TOOL_PROGRESSION', 'no_stone_axe', seed, t, 'village', '(D5+)',
            'zero living adults crafted a stone_axe by tick 4000 (Day 5)'
          );
        }
      }
      if (t % SAMPLE_STEP === 0) checkSample(t);
    }
    if (TOTAL_TICKS >= 4000 && !toolProgressionChecked && !stoneAxeAchieved && !hasCraftedTool()) {
      recorder.record(
        'TOOL_PROGRESSION', 'no_stone_axe', seed, TOTAL_TICKS, 'village', '(D5+)',
        `zero living adults crafted a stone_axe by tick ${TOTAL_TICKS}`
      );
    }

    if (Sim.Logger && Sim.Logger.getEntries) {
      const entries = Sim.Logger.getEntries();
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e && e.type === 'LOOP_WARN') loopWarns++;
        if (e && e.type === 'PATH_WARN') pathWarns++;
      }
    }

    let alive = 0;
    let births = 0;
    let deaths = 0;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n) continue;
      if (n.alive) alive++;
      else deaths++;
      if ((n.gen || 1) > 1) births++;
    }
    const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
    console.log(
      `  seed=${seed} | ${(elapsedMs / TOTAL_TICKS).toFixed(3)} ms/tick (${(elapsedMs / 1000).toFixed(1)}s) | ` +
      `D${world.day} ${world.season} | alive=${alive} deaths=${deaths} births=${births} | ` +
      `ENGINE_ERR=${engineErrs} LOOP_WARN=${loopWarns} PATH_WARN=${pathWarns}`
    );
  } finally {
    Sim.NPC.prototype.say = origSay;
    Math.random = prevRand;
  }
}

console.log(`[Invariant Checker] ${Sim.BUILD_VERSION} | seeds=${SEEDS.join(',')} | ticks=${TOTAL_TICKS} | sample=${SAMPLE_STEP}`);
const recorder = makeRecorder();
for (let i = 0; i < SEEDS.length; i++) {
  runSeed(SEEDS[i], recorder);
}

console.log('\n=== INVARIANT VIOLATION REPORT ===');
const total = recorder.totalDistinct();
if (total === 0) {
  console.log('ZERO VIOLATIONS FOUND.');
  process.exit(0);
}

const orderedCats = [
  'STARTING_RESOURCES',
  'TOOL_PROGRESSION',
  'SINGLETON_CIVIC',
  'ENGINE_ERROR',
  'UNIQUE_WORKSTATION',
  'CRATE_CAP',
  'CAMPFIRE_DENSITY',
  'STALE_OWNERSHIP',
  'EXILE_CALLING',
  'FRONTIER_LEAK',
  'WILDLIFE_CORNER',
  'STUCK_NPC',
  'CUSTODY_CONTAMINATION',
  'BARK_SPAM'
];

for (const cat of orderedCats) {
  const list = recorder.byCategory.get(cat);
  if (!list || list.length === 0) continue;
  console.log(`\n[${cat}] — ${list.length} distinct violation(s)`);
  const show = list.slice(0, 25);
  for (let i = 0; i < show.length; i++) {
    const r = show[i];
    const span = r.firstTick === r.lastTick ? `T${r.firstTick}` : `T${r.firstTick}–T${r.lastTick} (×${r.occurrences})`;
    console.log(`  seed=${r.seed} | ${span} | ${r.entity} @ ${r.coords} | ${r.detail}`);
  }
  if (list.length > 25) {
    console.log(`  ... and ${list.length - 25} more`);
  }
}

console.log(`\nTOTAL DISTINCT VIOLATIONS: ${total}`);
process.exit(1);
