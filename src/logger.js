window.Sim = window.Sim || {};

// ============================================================================
// v1.0.1 — DEVELOPER "BLACK BOX" FLIGHT RECORDER (Zero-DOM Pre-Allocated Ring)
// Records up to 6,000 structured behind-the-scenes telemetry events in-place
// without touching the DOM during simulation ticks.
// Categories: INIT, SNAPSHOT, CRIME, RUMOR, TRIBUNAL, TRAIT_AWAKEN, EXILE,
//             ESTATE_EXPAND, TERRITORY_DISPUTE, PATH_WARN, LOOP_WARN, AUTOPSY, ENGINE_ERR
// ============================================================================

(() => {
  const MAX_ENTRIES = 6000;
  const ring = new Array(MAX_ENTRIES);
  let recentErrorSlots = Object.create(null);
  for (let i = 0; i < MAX_ENTRIES; i++) {
    ring[i] = {
      tick: 0,
      day: 1,
      timeStr: '',
      season: '',
      cat: '',
      msg: '',
      data: null,
      repeatCount: 1,
      lastTick: 0,
      _errSig: ''
    };
  }

  Sim.Logger = {
    maxEntries: MAX_ENTRIES,
    entries: ring,
    head: 0,
    count: 0,
    totalLogged: 0,
    sessionStartIso: new Date().toISOString(),
    catCounts: Object.create(null),
    _world: null,
    _fps: 60,

    reset(world = null) {
      this.head = 0;
      this.count = 0;
      this.totalLogged = 0;
      this.sessionStartIso = new Date().toISOString();
      this.catCounts = Object.create(null);
      recentErrorSlots = Object.create(null);
      this._world = world;
      for (let i = 0; i < MAX_ENTRIES; i++) {
        ring[i].data = null;
        ring[i].repeatCount = 1;
        ring[i].lastTick = 0;
        ring[i]._errSig = '';
      }
      this.record('INIT', `Black Box Flight Recorder initialized (${Sim.BUILD_VERSION || 'v1.5.3'})`, {
        grid: [Sim.CONFIG.GRID_W, Sim.CONFIG.GRID_H],
        maxPop: Sim.CONFIG.MAX_POP
      }, world);
    },

    setFps(fps) {
      this._fps = fps;
    },

    record(cat, msg, data = null, world = null) {
      const w = world || this._world;
      const normCat = cat || 'INFO';
      const normMsg = msg || '';
      const tickNow = w ? w.tickCount : 0;

      let errSig = '';
      if (normCat === 'ENGINE_ERR') {
        const stackHead = (data && data.stack)
          ? String(data.stack).split('\n').slice(0, 2).join('|')
          : '';
        errSig = `${normMsg}||${stackHead}`;
        const prevSlot = this.count > 0 ? ring[(this.head - 1 + MAX_ENTRIES) % MAX_ENTRIES] : null;
        const mappedIdx = recentErrorSlots[errSig];
        let matchSlot = null;
        if (prevSlot && prevSlot.cat === 'ENGINE_ERR' && prevSlot._errSig === errSig) {
          matchSlot = prevSlot;
        } else if (mappedIdx !== undefined && ring[mappedIdx] &&
                   ring[mappedIdx].cat === 'ENGINE_ERR' && ring[mappedIdx]._errSig === errSig) {
          matchSlot = ring[mappedIdx];
        }
        if (matchSlot) {
          matchSlot.repeatCount = (matchSlot.repeatCount || 1) + 1;
          matchSlot.lastTick = tickNow;
          this.totalLogged++;
          this.catCounts.ENGINE_ERR = (this.catCounts.ENGINE_ERR || 0) + 1;
          return;
        }
      }

      const slot = ring[this.head];
      slot.tick = tickNow;
      slot.day = w ? w.day : 1;
      slot.timeStr = w && w.getTimeString ? w.getTimeString() : 'Init';
      slot.season = w ? (w.season || 'Spring') : 'Spring';
      slot.cat = normCat;
      slot.msg = normMsg;
      slot.data = data;
      slot.repeatCount = 1;
      slot.lastTick = tickNow;
      slot._errSig = errSig;

      if (normCat === 'ENGINE_ERR') {
        recentErrorSlots[errSig] = this.head;
      }

      this.head = (this.head + 1) % MAX_ENTRIES;
      if (this.count < MAX_ENTRIES) this.count++;
      this.totalLogged++;
      this.catCounts[slot.cat] = (this.catCounts[slot.cat] || 0) + 1;
      if (Sim.DVR && Sim.DVR.onLogEvent) {
        Sim.DVR.onLogEvent(normCat, normMsg, data, w);
      }
    },

    recordDailySnapshot(world, npcs) {
      if (!world || !npcs) return;
      let alive = 0;
      let adults = 0;
      let elders = 0;
      let kids = 0;
      let exiles = 0;
      let housed = 0;
      let darkAlive = 0;
      let sumFun = 0;
      const callings = Object.create(null);
      const traits = Object.create(null);
      const clans = Object.create(null);

      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n.alive) continue;
        alive++;
        const stg = n.getStage();
        if (stg === 'Child') kids++;
        else if (stg === 'Elder') elders++;
        else adults++;

        if (n.isExiled) exiles++;
        if (n.homeRoomId > 0) housed++;
        sumFun += (typeof n.fun === 'number' ? n.fun : 65);
        if (n.hasDarkTrait && n.hasDarkTrait()) darkAlive++;

        const c = n.calling || 'Villager';
        callings[c] = (callings[c] || 0) + 1;
        const clName = n.getFactionName ? n.getFactionName(world) : (n.faction || 'Unaligned');
        clans[clName] = (clans[clName] || 0) + 1;
        if (n.traits) {
          for (let ti = 0; ti < n.traits.length; ti++) {
            const tr = n.traits[ti];
            traits[tr] = (traits[tr] || 0) + 1;
          }
        }
      }

      if (Sim.Meta && Sim.Meta.discoverCalling && world.tavern && world.tavernEstateId > 0 && (callings['Tavernkeep'] || 0) > 0) {
        Sim.Meta.discoverCalling('Tavernkeep', { world });
      }
      const s = world.stats || {};
      const avgFun = alive > 0 ? Math.round(sumFun / alive) : 65;
      const festivalActive = world.isCurrentSeasonFestival ? world.isCurrentSeasonFestival() : true;
      const yearFestivals = world.formatFestivalMask ? world.formatFestivalMask(world.yearFestivalMask, true) : 'None';
      if (world.stats) world.stats.avgFun = avgFun;
      this.record('SNAPSHOT', `Day ${world.day} (${world.season}, ${world.weather}, ${world.ambientTemp.toFixed(1)}C) — Pop ${alive} (A:${adults} E:${elders} C:${kids} Ex:${exiles}), Food ${s.storedBerries || 0}B/${s.storedRations || 0}R, Homes ${s.enclosedHomes || 0} (Multi:${s.multiRoomEstates || 0} Manor:${s.stoneManors || 0} Feuds:${s.turfFeuds || 0}), Fun:${avgFun} Marks:${world.civicMarks || 0} Decor:${(world.seasonalDecor && world.seasonalDecor.length) || 0} Fest:${festivalActive ? 'Y' : 'N'}(${yearFestivals}), FPS ${this._fps}`, {
        pop: { alive, adults, elders, kids, exiles, housed, totalBorn: npcs.length },
        civic: {
          avgFun,
          civicMarks: world.civicMarks || 0,
          civicMarksEarned: s.civicMarksEarned || 0,
          playerProps: (world.playerProps && world.playerProps.length) || 0,
          pillorySentences: s.pillorySentences || 0,
          tomatoThrows: s.tomatoThrows || 0,
          arenaBouts: s.arenaBouts || 0,
          seasonalDecor: (world.seasonalDecor && world.seasonalDecor.length) || 0,
          festivalActive,
          yearFestivalMask: world.yearFestivalMask ?? 0,
          yearFestivals,
          festiveCount: traits['festive'] || 0
        },
        food: {
          rawStored: s.storedBerries || 0,
          dryStored: s.storedRations || 0,
          smokedMeat: s.storedSmokedMeat || 0,
          grain: s.storedGrain || 0,
          rawMeat: s.storedRawMeat || 0,
          rawHide: s.storedRawHide || 0,
          ripeWild: s.ripeBerries || 0,
          bushes: s.bushCount || 0,
          trees: s.treeCount || 0
        },
        hunting: {
          hunters: callings['Hunter'] || 0,
          wildGame: s.wildGame || 0,
          hunts: s.hunts || 0,
          smokedMeat: s.storedSmokedMeat || 0,
          curedLeather: s.storedLeather || 0,
          rawMeat: s.storedRawMeat || 0,
          rawHide: s.storedRawHide || 0,
          poachings: s.poachings || 0
        },
        fishing: {
          fishShoals: s.fishShoals || 0,
          fishCatches: s.fishCatches || 0,
          smokedFish: s.storedSmokedFish || 0,
          rawFish: s.storedRawFish || 0,
          docks: s.fishingDocks || 0,
          traps: s.fishTraps || 0,
          trapRaids: s.fishTrapRaids || 0
        },
        homes: s.enclosedHomes || 0,
        totalRooms: s.totalRooms || s.enclosedHomes || 0,
        multiRoomEstates: s.multiRoomEstates || 0,
        stoneManors: s.stoneManors || 0,
        turfFeuds: s.turfFeuds || 0,
        tavernBuilt: s.tavernBuilt || 0,
        tavernAle: s.tavernAle || 0,
        tavernBrawls: s.tavernBrawls || 0,
        alchemy: {
          herbPatches: s.herbPatches || 0,
          storedHerbs: s.storedHerbs || 0,
          storedPoultices: s.storedPoultices || 0,
          storedFrostTonics: s.storedFrostTonics || 0,
          storedCalmingDraughts: s.storedCalmingDraughts || 0,
          remediesDistilled: s.remediesDistilled || 0,
          remediesUsed: s.remediesUsed || 0,
          toxinsBrewed: s.toxinsBrewed || 0,
          poisonsSold: s.poisonsSold || 0,
          poisonMurders: s.poisonMurders || 0
        },
        darkCatalystsAlive: darkAlive,
        societies: (() => {
          const socList = world.societies || [];
          let activeCount = 0;
          let syndSummary = null;
          let cultSummary = null;
          for (let si = 0; si < socList.length; si++) {
            const sc = socList[si];
            if (!sc || !sc.active) continue;
            activeCount++;
            const sum = {
              name: sc.name,
              members: sc.memberIds ? sc.memberIds.length : 0,
              exposed: sc.exposedMemberIds ? sc.exposedMemberIds.length : 0,
              extortions: sc.extortions || 0,
              rituals: sc.ritualCount || 0,
              sleuthProgress: +(sc.sleuthProgress || 0).toFixed(2),
              warrantIssued: Boolean(sc.warrantIssued)
            };
            if (sc.type === 'syndicate') syndSummary = sum;
            else if (sc.type === 'cult') cultSummary = sum;
          }
          return { activeCount, dismantledCount: s.societiesDismantled || 0, syndicate: syndSummary, cult: cultSummary };
        })(),
        callings,
        traits,
        clans,
        crime: {
          murders: s.murders || 0,
          tribunals: s.tribunals || 0,
          guilty: s.tribunalGuilty || 0,
          innocent: s.tribunalInnocent || 0,
          exiles: s.exiles || 0,
          tribunalExiles: s.tribunalExiles || 0,
          outlandsCount: (world.outlands && world.outlands.length) || 0,
          thefts: s.thefts || 0,
          skirmishes: s.skirmishes || 0
        },
        deaths: s.deaths ? { ...s.deaths } : null,
        fps: this._fps
      }, world);
    },

    getOrderedEntries() {
      const out = new Array(this.count);
      const start = this.count < MAX_ENTRIES ? 0 : this.head;
      for (let i = 0; i < this.count; i++) {
        const slot = ring[(start + i) % MAX_ENTRIES];
        out[i] = {
          tick: slot.tick,
          day: slot.day,
          timeStr: slot.timeStr,
          season: slot.season,
          cat: slot.cat,
          msg: slot.msg,
          data: slot.data,
          repeatCount: slot.repeatCount || 1,
          lastTick: slot.lastTick || slot.tick
        };
      }
      return out;
    },

    formatReport(world, npcs, currentFps = null) {
      const fps = currentFps !== null ? currentFps : this._fps;
      const ver = Sim.BUILD_VERSION || 'v1.5.3';
      const exportIso = new Date().toISOString();
      const s = (world && world.stats) ? world.stats : {};

      let alive = 0;
      let adults = 0;
      let elders = 0;
      let kids = 0;
      let exiles = 0;
      let housed = 0;
      const mainCastLines = [];
      const commonfolkLines = [];

      if (npcs) {
        for (let i = 0; i < npcs.length; i++) {
          const n = npcs[i];
          if (!n.alive) continue;
          alive++;
          const stg = n.getStage();
          if (stg === 'Child') kids++;
          else if (stg === 'Elder') elders++;
          else adults++;
          if (n.isExiled) exiles++;
          if (n.homeRoomId > 0) housed++;

          const clanTag = n.getFactionName ? n.getFactionName(world) : (n.faction || 'Unaligned');
          const lodgTag = n.inLodging ? ` [LODGED:${n.lodgingFloor || 'lower'}]` : '';
          const line =
            `  #${n.id} ${n.name} (G${n.gen} ${stg} ${n.ageDays.toFixed(1)}d) [${n.calling}] Clan:${clanTag}` +
            `${n.isExiled ? ' [EXILED]' : ''}${lodgTag} Rm:${n.homeRoomId || '-'} Pos:(${n.x},${n.y}) ` +
            `HP:${Math.ceil(n.hp)}/${n.maxHp || 100} H:${n.hunger.toFixed(0)} W:${n.warmth.toFixed(0)} ` +
            `Tool:${n.tool} Traits:[${(n.traits || []).join(',')}] Act:"${n.action}"`;
          if (n.isCommonfolk) commonfolkLines.push(line);
          else mainCastLines.push(line);
        }
      }

      const catSummary = Object.keys(this.catCounts)
        .map((k) => `${k}:${this.catCounts[k]}`)
        .join(' | ');

      const header = [
        `================================================================================`,
        `ILLMANOR — BLACK BOX FLIGHT RECORDER (${ver})`,
        `================================================================================`,
        `Session Start : ${this.sessionStartIso}`,
        `Exported At   : ${exportIso}`,
        `World Time    : ${world ? world.getTimeString() : 'N/A'} (Tick ${world ? world.tickCount : 0})`,
        `Environment   : Weather=${world ? world.weather : 'N/A'} | Ambient=${world ? world.ambientTemp.toFixed(1) : '?'}C | SnowCover=${world ? (world.snowCover * 100).toFixed(0) : 0}% | FPS=${fps}`,
        `Population    : ${alive} Alive (Adults:${adults}, Elders:${elders}, Youth:${kids}, Exiles:${exiles}, Housed:${housed}) / ${npcs ? npcs.length : 0} Total Born`,
        `Economy/World : Estates=${s.enclosedHomes || 0} (Rooms:${s.totalRooms || 0}, MultiRoom:${s.multiRoomEstates || 0}, StoneManors:${s.stoneManors || 0}, TurfFeuds:${s.turfFeuds || 0}) | Tavern=${s.tavernBuilt || 0} (Ale:${s.tavernAle || 0}, Brawls:${s.tavernBrawls || 0}) | Stored=${s.storedBerries || 0} Raw + ${s.storedRations || 0} Dry + ${s.storedSmokedMeat || 0} Meat + ${s.storedSmokedFish || 0} Fish + ${s.storedGrain || 0} Grain | Hunting=Wild:${s.wildGame || 0}/Hunts:${s.hunts || 0}/Leather:${s.storedLeather || 0}/Poach:${s.poachings || 0} | Fishing=Shoals:${s.fishShoals || 0}/Catch:${s.fishCatches || 0}/Piers:${s.fishingDocks || 0}/Traps:${s.fishTraps || 0} | Cured=${s.lifetimeCured || 0} | Rotted=${s.lifetimeRotted || 0} | Bushes=${s.bushCount || 0} | Trees=${s.treeCount || 0}`,
        `Crime/Justice : Murders=${s.murders || 0} | Tribunals=${s.tribunals || 0} (Guilty:${s.tribunalGuilty || 0} / Innocent:${s.tribunalInnocent || 0}) | Exiles=${s.exiles || 0} | Thefts=${s.thefts || 0} | Skirmishes=${s.skirmishes || 0}`,
        `Deaths        : Total=${s.totalDeaths || 0} | ${s.deaths ? JSON.stringify(s.deaths) : '{}'}`,
        `Ring Buffer   : ${this.count} buffered / ${this.totalLogged} total events (${catSummary || 'none'})`,
        `--------------------------------------------------------------------------------`,
        `MAIN CAST (${mainCastLines.length}):`,
        ...(mainCastLines.length > 0 ? mainCastLines : ['  (No living main cast)']),
        `COMMONFOLK (${commonfolkLines.length}):`,
        ...(commonfolkLines.length > 0 ? commonfolkLines : ['  (No living commonfolk)']),
        `================================================================================`,
        `CHRONOLOGICAL EVENT STREAM (${this.count} entries, oldest -> newest):`,
        `================================================================================`
      ];

      const ordered = this.getOrderedEntries();
      const eventLines = new Array(ordered.length);
      for (let i = 0; i < ordered.length; i++) {
        const e = ordered[i];
        const tPad = String(e.tick).padStart(6, '0');
        const cPad = String(e.cat).padEnd(12, ' ');
        const jsonPart = e.data ? ` | ${JSON.stringify(e.data)}` : '';
        const repeatPart = (e.repeatCount && e.repeatCount > 1)
          ? ` (x${e.repeatCount}, last T${String(e.lastTick).padStart(6, '0')})`
          : '';
        eventLines[i] = `[T${tPad} | ${e.timeStr}] [${cPad}] ${e.msg}${repeatPart}${jsonPart}`;
      }

      return header.join('\n') + '\n' + eventLines.join('\n') + '\n';
    }
  };
})();
