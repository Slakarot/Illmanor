// src/npc_movement.js — Navigation, Doorway Thresholds, Anti-Stuck Watchdog & LOOP_WARN Auto-Breaker
(() => {
  const { DIRS_4, DIRS_8 } = Sim.NPCHelpers;
  // Pre-allocated zero-GC weighted A* buffers for Desire-Path (`0.85`) & Cobble Trade Road (`0.65`) routing
  const _astarMaxCells = Math.max(4096, Sim.CONFIG.GRID_W * Sim.CONFIG.GRID_H);
  const _heapCap = _astarMaxCells;
  const _gCost = new Float32Array(_astarMaxCells);
  const _closedStamp = new Uint32Array(_astarMaxCells);
  const _heapSlot = new Int32Array(_heapCap);
  const _heapF = new Float32Array(_heapCap);
  let _heapSize = 0;

  function heapPush(slot, fVal) {
    if (_heapSize >= _heapCap - 2) return;
    let pos = ++_heapSize;
    while (pos > 1) {
      const parent = pos >> 1;
      if (_heapF[parent] <= fVal) break;
      _heapSlot[pos] = _heapSlot[parent];
      _heapF[pos] = _heapF[parent];
      pos = parent;
    }
    _heapSlot[pos] = slot;
    _heapF[pos] = fVal;
  }

  function heapPop() {
    const topSlot = _heapSlot[1];
    const lastSlot = _heapSlot[_heapSize];
    const lastF = _heapF[_heapSize];
    _heapSize--;
    if (_heapSize > 0) {
      let pos = 1;
      const half = _heapSize >> 1;
      while (pos <= half) {
        let child = pos << 1;
        if (child < _heapSize && _heapF[child + 1] < _heapF[child]) child++;
        if (lastF <= _heapF[child]) break;
        _heapSlot[pos] = _heapSlot[child];
        _heapF[pos] = _heapF[child];
        pos = child;
      }
      _heapSlot[pos] = lastSlot;
      _heapF[pos] = lastF;
    }
    return topSlot;
  }

  Object.assign(Sim.NPC.prototype, {
  isTileOccupiedByOther(npcs, tx, ty, sleepingOnly = false) {
    if (!npcs) return false;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || !o.alive || o.isOffMap || o === this) continue;
      if (o.x === tx && o.y === ty) {
        if (!sleepingOnly || o.isSleeping || (o.action && o.action.indexOf('Sleeping') === 0)) return true;
      }
    }
    return false;
  },

  canReachTileBFS(world, tx, ty, maxRadius = 32) {
    if (!world || !world.inBounds(tx, ty)) return false;
    const t = world.grid[ty][tx];
    if (!this.isPassableForPath(t)) return false;
    if (this.x === tx && this.y === ty) return true;
    if (Math.max(Math.abs(tx - this.x), Math.abs(ty - this.y)) > maxRadius) return false;
    if (world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, tx, ty) &&
        world.hasAnyRiverBridge && !world.hasAnyRiverBridge()) {
      return false;
    }
    const reachCap = maxRadius > 48 ? 3200 : (maxRadius > 32 ? 2200 : 850);
    return this._findNextStepBFSPass(world, tx, ty, maxRadius, false, reachCap, false) !== null;
  },

  // v1.1.1: Strictly pick a walkable, unoccupied, BFS-reachable interior floor or BED tile (NEVER a WOOD_DOOR, HEARTH, CAMPFIRE, or wall!)
  findHomeTile(world, mode = 'shelter') {
    const T = Sim.CONFIG.TILES;
    if (!world || this.homeRoomId <= 0) return null;
    if (world.tickCount < (this._homeUnreachUntil || 0) &&
        !(world.grid[this.y] && world.grid[this.y][this.x] && world.grid[this.y][this.x].roomId === this.homeRoomId)) {
      return null;
    }
    const est = world.getEstateByRoomId ? world.getEstateByRoomId(this.homeRoomId) : null;
    const roomIds = (est && est.roomIds && est.roomIds.length > 0) ? est.roomIds : [this.homeRoomId];
    const npcs = this._npcs;
    let hadUnreachCandidate = false;

    // 1. Sleep mode: prioritize an unoccupied, reachable BED inside the Bedchamber Wing or cottage (skipping rooms with violent bloodied corpses!)
    const skipCorpseRoom = !this.hasTrait('bloodthirsty') && Boolean(world.roomHasBloodiedCorpse);
    if (mode === 'sleep') {
      if (world.inBounds(this.bedX, this.bedY) && !this.isTargetBlacklisted(world, this.bedX, this.bedY)) {
        const bt = world.grid[this.bedY][this.bedX];
        if (bt.isIndoors && bt.type === T.BED && !bt.onFire && this.isPassableForPath(bt) &&
            !(skipCorpseRoom && world.roomHasBloodiedCorpse(bt.roomId)) &&
            this.isInMyEstate(world, bt.roomId) && !this.isTileOccupiedByOther(npcs, this.bedX, this.bedY, false)) {
          const ownerAlive = bt.bedOwnerId > 0 && bt.bedOwnerId !== this.id &&
                             npcs && npcs[bt.bedOwnerId - 1] && npcs[bt.bedOwnerId - 1].alive &&
                             npcs[bt.bedOwnerId - 1].isInMyEstate(world, bt.roomId);
          if (!ownerAlive && this.canReachTileBFS(world, this.bedX, this.bedY, 32)) {
            bt.bedOwnerId = this.id;
            return { x: this.bedX, y: this.bedY, isBed: true };
          }
        }
      }

      let bestBed1 = null;
      let bestBed1Score = -9999;
      let bestBed2 = null;
      let bestBed2Score = -9999;
      for (let ri = 0; ri < roomIds.length; ri++) {
        const rm = world.getRoomById(roomIds[ri]);
        if (!rm || (skipCorpseRoom && world.roomHasBloodiedCorpse(rm.id))) continue;
        const roleBonus = rm.role === 'bedchamber' ? 40 : (rm.role === 'hearth' ? 10 : 0);
        for (let y = rm.minY; y <= rm.maxY; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (!t.isIndoors || t.roomId !== rm.id || t.type !== T.BED || t.onFire) continue;
            if (!this.isPassableForPath(t) || this.isTargetBlacklisted(world, x, y)) continue;
            // Mark BED occupied if another household member is currently standing/sleeping on it!
            if (this.isTileOccupiedByOther(npcs, x, y, false)) continue;
            const oid = t.bedOwnerId || 0;
            const ownerObj = (oid > 0 && npcs) ? npcs[oid - 1] : null;
            const isMine = oid === this.id;
            const isFree = oid === 0 || !ownerObj || !ownerObj.alive || !ownerObj.isInMyEstate(world, rm.id) ||
                           (ownerObj !== this && ownerObj.x !== x && ownerObj.y !== y && !ownerObj.isSleepHour(world));
            let partnerAdjBonus = 0;
            if (this.partnerId > 0 && npcs) {
              const ptObj = npcs[this.partnerId - 1];
              if (ptObj && ptObj.alive && ptObj.bedX >= 0 && ptObj.bedY >= 0 &&
                  (Math.abs(ptObj.bedX - x) + Math.abs(ptObj.bedY - y) === 1)) {
                partnerAdjBonus = 15;
              }
            }
            const sc = (isMine ? 100 : (isFree ? 30 : 5)) + roleBonus + partnerAdjBonus - (Math.abs(x - this.x) + Math.abs(y - this.y)) * 0.25;
            if (sc > bestBed1Score) {
              bestBed2 = bestBed1;
              bestBed2Score = bestBed1Score;
              bestBed1Score = sc;
              bestBed1 = { x, y, isBed: true };
            } else if (sc > bestBed2Score) {
              bestBed2Score = sc;
              bestBed2 = { x, y, isBed: true };
            }
          }
        }
      }
      let bestBed = null;
      const bedRad = (bx, by) => Math.min(64, Math.max(32, Math.abs(bx - this.x) + Math.abs(by - this.y) + 10));
      if (bestBed1 && (this.isInSameIndoorRoomAs(world, bestBed1.x, bestBed1.y) || this.canReachTileBFS(world, bestBed1.x, bestBed1.y, bedRad(bestBed1.x, bestBed1.y)))) {
        bestBed = bestBed1;
      } else if (bestBed2 && (this.isInSameIndoorRoomAs(world, bestBed2.x, bestBed2.y) || this.canReachTileBFS(world, bestBed2.x, bestBed2.y, bedRad(bestBed2.x, bestBed2.y)))) {
        bestBed = bestBed2;
      } else if (bestBed1) {
        hadUnreachCandidate = true;
      }
      if (bestBed) {
        const bt = world.grid[bestBed.y][bestBed.x];
        if (!bt.bedOwnerId || bt.bedOwnerId === this.id) {
          bt.bedOwnerId = this.id;
          this.bedX = bestBed.x;
          this.bedY = bestBed.y;
        }
        return bestBed;
      }
    }

    // 2. Shelter / Hearth / Fallback interior floor selection (NEVER WOOD_DOOR, ALWAYS walkable & reachable!)
    let best1X = -1, best1Y = -1, best1Score = -9999;
    let best2X = -1, best2Y = -1, best2Score = -9999;
    const targetHearthRoom = est ? est.hearthRoomId : this.homeRoomId;

    for (let ri = 0; ri < roomIds.length; ri++) {
      const rm = world.getRoomById(roomIds[ri]);
      if (!rm || (skipCorpseRoom && world.roomHasBloodiedCorpse(rm.id))) continue;
      const roomPref = (mode === 'sleep' && rm.role === 'bedchamber')
        ? 25
        : ((mode !== 'sleep' && rm.id === targetHearthRoom) ? 25 : 0);

      for (let y = rm.minY; y <= rm.maxY; y++) {
        for (let x = rm.minX; x <= rm.maxX; x++) {
          const t = world.grid[y][x];
          if (!t.isIndoors || t.roomId !== rm.id || t.onFire) continue;
          if (Sim.isAnyDoorTile(t.type) || t.type === T.HEARTH || t.type === T.CAMPFIRE) continue;
          if (mode === 'sleep' && ((Sim.isForbiddenSleepTile && Sim.isForbiddenSleepTile(t.type)) || this.blocksAnyDoorway(world, x, y))) continue;
          if (!this.isPassableForPath(t) || this.isTargetBlacklisted(world, x, y)) continue;

          const occupied = this.isTileOccupiedByOther(npcs, x, y, false);
          if (mode === 'sleep' && occupied && !(this.x === x && this.y === y)) continue;

          let sc = roomPref - (Math.abs(x - this.x) + Math.abs(y - this.y)) * 0.2;
          if (occupied) sc -= 18;
          if (t.type === T.STONE_FLOOR || t.type === T.WOOD_FLOOR) sc += 6;
          if (mode === 'sleep' && t.type === T.BED && !occupied) sc += 14;
          if (mode !== 'sleep' && Sim.isForbiddenSleepTile && Sim.isForbiddenSleepTile(t.type)) sc -= 24;
          if (t.type.isStorage) sc -= 10;
          if (this.blocksAnyDoorway(world, x, y)) sc -= 16;
          if (mode === 'hearth' || mode === 'shelter') sc += Math.min(12, t.temp * 0.3);

          if (sc > best1Score) {
            best2X = best1X; best2Y = best1Y; best2Score = best1Score;
            best1X = x; best1Y = y; best1Score = sc;
          } else if (sc > best2Score) {
            best2X = x; best2Y = y; best2Score = sc;
          }
        }
      }
    }

    if (best1X >= 0) {
      const r1 = Math.min(64, Math.max(32, Math.abs(best1X - this.x) + Math.abs(best1Y - this.y) + 10));
      if (this.isInSameIndoorRoomAs(world, best1X, best1Y) || this.canReachTileBFS(world, best1X, best1Y, r1)) {
        return { x: best1X, y: best1Y, isBed: world.grid[best1Y][best1X].type === T.BED };
      }
      hadUnreachCandidate = true;
    }
    if (best2X >= 0) {
      const r2 = Math.min(64, Math.max(32, Math.abs(best2X - this.x) + Math.abs(best2Y - this.y) + 10));
      if (this.isInSameIndoorRoomAs(world, best2X, best2Y) || this.canReachTileBFS(world, best2X, best2Y, r2)) {
        return { x: best2X, y: best2Y, isBed: world.grid[best2Y][best2X].type === T.BED };
      }
      hadUnreachCandidate = true;
    }
    if (hadUnreachCandidate) {
      this._homeUnreachUntil = world.tickCount + 25;
    }
    return null;
  },

  // v1.1.0: Eliminate "Doorway Camping" — if an NPC ends a tick idle/stationary/sleeping on a WOOD_DOOR, nudge 1 orthogonal tile off!
  nudgeOffDoorwayIfIdle(world) {
    if (!this.alive || !world) return false;
    const T = Sim.CONFIG.TILES;
    const cur = world.grid[this.y] && world.grid[this.y][this.x];
    if (!cur) return false;
    const onStairs = !this.inLodging && cur.type === T.LOFT_STAIRS && !/Heading to Boarding Loft/.test(this.action || '');
    if (!cur.type.isDoor && !onStairs) return false;
    if (cur.type === T.CELL_DOOR && this.isImprisoned) return false;
    if (onStairs) {
      if (this.exitTarget && world.tickCount < this.exitTarget.expireTick) return false;
      const open = (world.findOpenIndoorFloorTile && cur.roomId > 0)
        ? world.findOpenIndoorFloorTile(cur.roomId, this.x, this.y, this._npcs, this.id)
        : null;
      if (open && (open.x !== this.x || open.y !== this.y)) {
        const d = Math.abs(open.x - this.x) + Math.abs(open.y - this.y);
        if (d === 1 && this.canStepBetween(world, this.x, this.y, open.x, open.y)) {
          this.commitFootstep(world, open.x, open.y, 1);
          return true;
        }
        if (this.moveToward(world, open.x, open.y)) return true;
      }
      for (let i = 0; i < 4; i++) {
        const nx = this.x + DIRS_4[i][0];
        const ny = this.y + DIRS_4[i][1];
        if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
        const nt = world.grid[ny][nx];
        if (nt && !nt.type.isDoor && nt.type !== T.LOFT_STAIRS) {
          this.commitFootstep(world, nx, ny, 1);
          return true;
        }
      }
      return false;
    }

    const wasSleeping = this.isSleeping;
    // Never allow sleeping on a doorway threshold!
    if (this.isSleeping) {
      this.isSleeping = false;
    }

    // v1.1.1: Strictly ONLY nudge when idle & stationary with no active path/exitTarget (NEVER while traversing a path!)
    if (!wasSleeping) {
      if (this.x !== this._prevX || this.y !== this._prevY) return false;
      if (this.exitTarget && world.tickCount < this.exitTarget.expireTick) return false;
      if (this._targetX >= 0 && (this._targetX !== this.x || this._targetY !== this.y)) return false;
      if (this._didStationaryWork) return false;
    }

    const headingOut = this.isExiled || this.isCondemned || this.fleeingToOutlands ||
      /outside|patrol|drift|walk alone|mentor|outlands/i.test(this.action || '');
    const wantsInside = !headingOut && this.homeRoomId > 0 && (
      wasSleeping ||
      this._warmingUp ||
      this.isSleepHour(world) ||
      world.weather === 'Rain' ||
      world.weather === 'Snow' ||
      /home|sleep|indoors|hearth|bed|warm|dry/i.test(this.action || '')
    );

    // Pass 1: Step orthogonally onto preferred side (true interior floor if heading in, exterior non-door if heading out)
    for (let i = 0; i < 4; i++) {
      const nx = this.x + DIRS_4[i][0];
      const ny = this.y + DIRS_4[i][1];
      if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      const nt = world.grid[ny][nx];
      if (nt.type.isDoor) continue;
      if (wantsInside && nt.isIndoors && this.isInMyEstate(world, nt.roomId)) {
        this.commitFootstep(world, nx, ny, 1);
        return true;
      }
      if (!wantsInside && !nt.isIndoors) {
        this.commitFootstep(world, nx, ny, 1);
        return true;
      }
    }

    // Pass 1b: On an interior partition door while heading out, prefer stepping into the Hearth Room (closer to exterior exit door)!
    if (!wantsInside && cur.doorRoomId > 0 && cur.doorRoomIdB > 0) {
      for (let i = 0; i < 4; i++) {
        const nx = this.x + DIRS_4[i][0];
        const ny = this.y + DIRS_4[i][1];
        if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
        const nt = world.grid[ny][nx];
        const rm = nt.roomId > 0 ? world.getRoomById(nt.roomId) : null;
        if (rm && rm.role === 'hearth') {
          this.commitFootstep(world, nx, ny, 1);
          return true;
        }
      }
    }

    // Pass 2: Any passable orthogonal non-door tile so doorways stay unobstructed!
    for (let i = 0; i < 4; i++) {
      const nx = this.x + DIRS_4[i][0];
      const ny = this.y + DIRS_4[i][1];
      if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      const nt = world.grid[ny][nx];
      if (!nt.type.isDoor) {
        this.commitFootstep(world, nx, ny, 1);
        return true;
      }
    }
    return false;
  },

  stepCommittedJourney(world) {
    const jl = this.journeyLock;
    if (!jl) return false;
    if (world.tickCount >= jl.expireTick || !world.inBounds(jl.tx, jl.ty) ||
        this.isTargetBlacklisted(world, jl.tx, jl.ty) || this.isActionBlocked(world, jl.action) ||
        (jl.intentTag && this.isIntentBlocked && this.isIntentBlocked(world, jl.intentTag))) {
      this.journeyLock = null;
      return false;
    }
    const arrived = jl.mode === 'adjacent'
      ? (Math.abs(this.x - jl.tx) + Math.abs(this.y - jl.ty) <= 1)
      : (this.x === jl.tx && this.y === jl.ty);
    if (arrived) {
      // Arrived! Preserve both the explicit intent tag and display action for follow-through on arrival!
      this._justArrivedAction = jl.action || '';
      this._arrivedIntentTag = jl.intentTag || '';
      this.journeyLock = null;
      return false;
    }
    const moved = jl.mode === 'adjacent'
      ? this.moveAdjacentTo(world, jl.tx, jl.ty)
      : this.moveToward(world, jl.tx, jl.ty);
    if (moved) {
      this._activeIntentTag = jl.intentTag || this._activeIntentTag || '';
      this.action = jl.action;
      return true;
    }
    this.blacklistTarget(world, jl.tx, jl.ty, 150);
    this.journeyLock = null;
    return false;
  },

  recordActionAndJourney(world, prevX, prevY) {
    if (!this.alive || !world) return;
    const act = this.action || '';

    // Completing actual stationary work at a destination (harvesting, building, refueling, eating, sleeping) resets unproductive oscillation history!
    if (this._didStationaryWork || this.isSleeping) {
      this.journeyLock = null;
      if (this._errandDomain === 'harvest_haul' &&
          (act === 'Storing harvest in estate pantry' || act === 'Storing harvest in estate larder' || world.tickCount >= (this._harvestHaulLockedUntil || 0))) {
        this.clearWorkErrand('harvest_haul');
      }
      this._recentActCount = 0;
      this._lastActionSeen = act;
      return;
    }

    // Emergency combat/fleeing/fire-dousing/gaol/alert reflexes reset routine task oscillation tracking!
    if (/^(Fleeing|Fighting|Brawling|Chasing|Pursuing condemned|Cornered|Spared yielding|Knocked down|Broke up|Hurrying to stop|Washing blood|Keeping clear|Beating out flames|Rushing to beat out flames|Sheltering indoors|Hunting spotted exile|Spotted—sprinting|Retreating to Outlands|Fleeing into Outlands|Pacing in Town Jail|Peering through jail bars|Locked in Town Jail|Pacing in Stone Gaol|Peering through gaol bars|Locked in Stone Gaol)/.test(act)) {
      this.journeyLock = null;
      this._recentActCount = 0;
      this._lastActionSeen = act;
      return;
    }

    // 1. Track last 4 distinct uncompleted task transitions & auto-break A -> B -> A -> B oscillations within 120 ticks!
    const isIdleFallback = act === 'Relaxing around the village' || act === 'Strolling peacefully' ||
                           act === 'Drifting on the village fringe' || act === 'Exploring' ||
                           act === 'Wandering' || act === 'Taking a quiet walk alone' ||
                           /^Stepping out/.test(act);
    if (act && !isIdleFallback && act !== this._lastActionSeen && act !== 'Dead' && act !== 'Murdered') {
      this._lastActionSeen = act;
      const ra = this.recentActions;
      ra[0].action = ra[1].action; ra[0].tag = ra[1].tag; ra[0].tx = ra[1].tx; ra[0].ty = ra[1].ty; ra[0].mode = ra[1].mode; ra[0].tick = ra[1].tick;
      ra[1].action = ra[2].action; ra[1].tag = ra[2].tag; ra[1].tx = ra[2].tx; ra[1].ty = ra[2].ty; ra[1].mode = ra[2].mode; ra[1].tick = ra[2].tick;
      ra[2].action = ra[3].action; ra[2].tag = ra[3].tag; ra[2].tx = ra[3].tx; ra[2].ty = ra[3].ty; ra[2].mode = ra[3].mode; ra[2].tick = ra[3].tick;
      ra[3].action = act;
      ra[3].tag = this._activeIntentTag || '';
      ra[3].tx = this._targetX;
      ra[3].ty = this._targetY;
      ra[3].mode = this._lastStepMode || 'toward';
      ra[3].tick = world.tickCount;
      if (this._recentActCount < 4) this._recentActCount++;

      if (this._recentActCount >= 4 &&
          ra[0].action && ra[1].action &&
          ra[0].action !== ra[1].action &&
          ra[0].action === ra[2].action &&
          ra[1].action === ra[3].action &&
          (ra[3].tick - ra[0].tick) <= 120) {
        const actA = ra[2].action;
        const tagA = ra[2].tag || '';
        const actB = ra[3].action;
        const tagB = ra[3].tag || '';
        if (Sim.Logger) {
          Sim.Logger.record('LOOP_WARN', `Oscillation on ${this.name}: "${actA}" <-> "${actB}"`, {
            npc: this.name,
            npcId: this.id,
            actionA: actA,
            actionB: actB,
            spanTicks: ra[3].tick - ra[0].tick,
            pos: [this.x, this.y]
          }, world);
        }
        // Put Action B (& its intent domain tag) on a 200-tick per-NPC cooldown & force Action A completion or fallback!
        this.blockAction(world, actB, 200);
        if (tagB && tagB !== tagA && this.blockIntentTag) this.blockIntentTag(world, tagB, 200);
        if (tagB === 'check_rack' || tagB === 'hang_rack' || /drying rack/i.test(actB)) this._rackCooldownUntil = world.tickCount + 200;
        if (tagB === 'tend_curing_fire' || /curing fire/i.test(actB)) this._tendCuringCooldownUntil = world.tickCount + 200;

        const keepTx = ra[2].tx;
        const keepTy = ra[2].ty;
        const keepMode = ra[2].mode || 'adjacent';
        for (let k = 0; k < 4; k++) { ra[k].action = ''; ra[k].tag = ''; }
        this._recentActCount = 0;

        if (keepTx >= 0 && keepTy >= 0 && world.inBounds(keepTx, keepTy) &&
            !this.isActionBlocked(world, actA) && !(tagA && this.isIntentBlocked && this.isIntentBlocked(world, tagA))) {
          this.journeyLock = {
            action: actA,
            intentTag: tagA,
            tx: keepTx,
            ty: keepTy,
            mode: keepMode,
            expireTick: world.tickCount + 50
          };
          this._activeIntentTag = tagA;
          this.action = actA;
        } else {
          this.journeyLock = null;
          this.moveCooldown = Math.max(this.moveCooldown, 4);
        }
        return;
      }
    }

    // 2. Journey-Until-Arrival Commitment: lock static-tile travel tasks until reaching target!
    if (!this.journeyLock && this._targetX >= 0 && this._targetY >= 0 && (this.x !== prevX || this.y !== prevY)) {
      const mode = this._lastStepMode || 'toward';
      const notYetArrived = mode === 'adjacent'
        ? (Math.abs(this.x - this._targetX) + Math.abs(this.y - this._targetY) > 1)
        : (this.x !== this._targetX || this.y !== this._targetY);
      const isDynamicPersonOrWander = /^(Visiting|Seeking out|Courting|Joining partner|Bringing|Going to comfort|Going to feed|Going to stoke|Hurrying|Chasing|Stalking|Fleeing|Keeping clear|Drifting|Exploring|Strolling|Relaxing|Taking a quiet|Stepping out|Patrolling|Night watch)/.test(act);
      const isRoutineChore = /^(Hauling|Stocking|Stashing|Provisioning|Loading|Checking drying|Cutting|Quarrying|Gathering|Strolling home at dusk|Tending|Visiting memorial|Paying respects|Sowing|Harvesting|Feeding livestock|Inscribing|Studying)/.test(act);
      if (notYetArrived && (!isDynamicPersonOrWander || isRoutineChore)) {
        const minLock = isRoutineChore ? (Sim.CONFIG.ROUTINE_CHORE_LOCK_TICKS || 26) : 55;
        this.journeyLock = {
          action: act,
          intentTag: this._activeIntentTag || '',
          tx: this._targetX,
          ty: this._targetY,
          mode,
          expireTick: world.tickCount + Math.max(26, minLock)
        };
      }
    }
  },

  isPassableForPath(tile) {
    if (!tile || tile.frontierLocked) return false;
    const T = Sim.CONFIG.TILES;
    const tp = tile.type;
    if (tp.blocksMovement) return false;
    if (tp === T.CELL_DOOR && this.isImprisoned && !this._canTraverseCellDoor) return false;
    return (tp.walkable || Boolean(tp.isDoor) || Boolean(tp.isBed) || Boolean(tp.isLoftStairs)) &&
           !tile.onFire &&
           tp !== T.CAMPFIRE &&
           tp !== T.HEARTH &&
           tile.temp < 130;
  },

  // v1.0.5: Orthogonal shoulder check for diagonal steps (forbids squeezing past walls, doors, gaol bars, water, or crates!)
  isShoulderWalkable(tile) {
    if (!tile || !this.isPassableForPath(tile)) return false;
    const T = Sim.CONFIG.TILES;
    const tp = tile.type;
    return !Sim.isWallTile(tp) &&
           tp !== T.WATER &&
           !Sim.isAnyDoorTile(tp) &&
           !tp.isStorage;
  },

  // v1.0.5 + v1.3.0: Strict No-Corner-Cut validator + Unconditional One-Way Doorway Egress for anyone inside!
  canStepBetween(world, x0, y0, x1, y1) {
    if (!world.inBounds(x1, y1)) return false;
    if (world.isTileUnlocked && !world.isTileUnlocked(x1, y1)) return false;
    const src = world.inBounds(x0, y0) ? world.grid[y0][x0] : null;
    const dest = world.grid[y1][x1];
    const T = Sim.CONFIG.TILES;
    const dx = x1 - x0;
    const dy = y1 - y0;
    if (dx === 0 && dy === 0) return false;

    // One-Way Egress Rule: non-imprisoned NPCs standing indoors or on a doorway may ALWAYS step orthogonally outward through doors!
    if (!this.isImprisoned && src && (src.isIndoors || src.type.isDoor) && (Math.abs(dx) + Math.abs(dy) === 1)) {
      if (dest.type.isDoor && !dest.onFire && dest.temp < 130) return true;
      if (src.type.isDoor && !dest.isIndoors && !dest.onFire && dest.temp < 130 &&
          dest.type.walkable && dest.type !== T.CAMPFIRE && dest.type !== T.HEARTH) {
        return true;
      }
    }
    // Fleeing banished Exiles outside must never re-enter doorways/rooms!
    if (this.isExiled && this.fleeingToOutlands && src && !src.isIndoors && (dest.isIndoors || dest.type.isDoor)) {
      return false;
    }

    // v3.0.1: Shared Boarding Hall doors allow residents/boarders & non-exiled adult visitors/workers
    if (src && !src.isIndoors && (dest.isIndoors || dest.type.isDoor)) {
      const destRm = dest.isIndoors ? dest.roomId : (dest.doorRoomId || dest.doorRoomIdB || 0);
      if (destRm > 0 && world.rooms && world.rooms[destRm - 1] && world.rooms[destRm - 1].isBoardingHallRoom) {
        const destEstId = world.rooms[destRm - 1].estateId || 0;
        const isResident = this.isCommonfolk || this.homeRoomId === destRm ||
          (destEstId > 0 && this.lodgingEstateId === destEstId);
        const allowBhEntry = isResident ||
          (this.getStage() !== 'Child' && !this.isExiled && !this.isImprisoned && !this.isCondemned);
        if (!allowBhEntry) return false;
      }
      // v3.5.0: Greg Shelter's clinic fellows may enter residential doors during diagnostic break-ins
      if ((this._diagnosticBreakInUntil || 0) > (world.tickCount || 0) && !this.isExiled && !this.isImprisoned) {
        // bypass lock check cleanly
      }
    }

    if (!this.isPassableForPath(dest)) return false;
    if (dx !== 0 && dy !== 0) {
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return false;
      // Villagers must NEVER step diagonally onto/off a door or phase diagonally across an indoor/outdoor wall boundary!
      if (!src || src.type.isDoor || dest.type.isDoor) return false;
      if (Boolean(src.isIndoors) !== Boolean(dest.isIndoors)) return false;
      if (src.isIndoors && dest.isIndoors && src.roomId !== dest.roomId) return false;
      const s1 = world.grid[y0][x0 + dx];
      const s2 = world.grid[y0 + dy][x0];
      if (!this.isShoulderWalkable(s1) || !this.isShoulderWalkable(s2)) return false;
    }
    return true;
  },

  isTargetBlacklisted(world, x, y) {
    return world.tickCount < this.unreachableTarget.expireTick &&
           x === this.unreachableTarget.x &&
           y === this.unreachableTarget.y;
  },

  blacklistTarget(world, x, y, duration = 150) {
    if (x < 0 || y < 0) return;
    this.unreachableTarget.x = x;
    this.unreachableTarget.y = y;
    this.unreachableTarget.expireTick = world.tickCount + duration;
  },

  // v2.9.6e: Zero-alloc 8-slot negative path cache (invalidated early whenever world._pathRev changes)
  isPathTargetUnreachable(world, tx, ty, adjacent = false) {
    const keys = this._negPathKey;
    if (!keys || !world) return false;
    const key = ((adjacent ? 1 : 0) << 20) | ((ty & 0x3FF) << 10) | (tx & 0x3FF);
    const now = world.tickCount | 0;
    const rev = world._pathRev | 0;
    const untils = this._negPathUntil;
    const revs = this._negPathRev;
    for (let i = 0; i < 8; i++) {
      if (keys[i] === key && now < untils[i] && revs[i] === rev) return true;
    }
    return false;
  },

  recordUnreachablePathTarget(world, tx, ty, adjacent = false, duration = 90) {
    if (!world || tx < 0 || ty < 0) return;
    if (!this._negPathKey) {
      this._negPathKey = new Int32Array(8);
      this._negPathKey.fill(-1);
      this._negPathUntil = new Int32Array(8);
      this._negPathRev = new Int32Array(8);
      this._negPathHead = 0;
    }
    const key = ((adjacent ? 1 : 0) << 20) | ((ty & 0x3FF) << 10) | (tx & 0x3FF);
    const until = (world.tickCount | 0) + (duration | 0);
    const rev = world._pathRev | 0;
    const keys = this._negPathKey;
    const untils = this._negPathUntil;
    const revs = this._negPathRev;
    for (let i = 0; i < 8; i++) {
      if (keys[i] === key) {
        untils[i] = until;
        revs[i] = rev;
        return;
      }
    }
    const slot = this._negPathHead & 7;
    this._negPathHead = (slot + 1) & 7;
    keys[slot] = key;
    untils[slot] = until;
    revs[slot] = rev;
    const lpf = world._lastPathFail;
    if (lpf && lpf.npcId === (this.id | 0) && lpf.toX === (tx | 0) && lpf.toY === (ty | 0)) {
      this._lastFailToX = lpf.toX;
      this._lastFailToY = lpf.toY;
      this._lastFailAdj = lpf.adjacent;
      this._lastFailReason = lpf.failReason;
      this._lastFailNodes = lpf.nodesExpanded;
      this._lastFailCap = lpf.nodeCap;
      this._lastFailGoal = lpf.goalTile;
    }
    if (world.logTaskBlocked && world.inBounds(tx, ty)) {
      const tt = world.grid[ty] && world.grid[ty][tx];
      const isLocked = Boolean((tt && tt.frontierLocked) || (world.isTileUnlocked && !world.isTileUnlocked(tx, ty)));
      const act = String(this.action || '').trim();
      const isWander = !act || /^(idle|wander|roam|stroll|relax|chatting|dry indoors|warming|resting|sleeping|heading to village square)/i.test(act);
      if (isLocked || !isWander) {
        world.logTaskBlocked(
          this,
          isWander ? 'reach target' : `reach ${act.slice(0, 32)}`,
          isLocked ? 'frontier_locked' : 'unreachable',
          isLocked ? 'target is inside locked frontier' : 'no walkable path found',
          [tx, ty]
        );
      }
    }
  },

  commitFootstep(world, nx, ny, baseCooldown = 0) {
    if (world && world.isTileUnlocked && !world.isTileUnlocked(nx, ny)) return false;
    const T = Sim.CONFIG.TILES;
    // Safety guardrail: if any caller ever attempts an illegal diagonal corner-cut, divert orthogonally or abort!
    if (Math.abs(nx - this.x) === 1 && Math.abs(ny - this.y) === 1 && !this.canStepBetween(world, this.x, this.y, nx, ny)) {
      if (this.canStepBetween(world, this.x, this.y, nx, this.y)) {
        ny = this.y;
      } else if (this.canStepBetween(world, this.x, this.y, this.x, ny)) {
        nx = this.x;
      } else {
        return false;
      }
    }
    const oldX = this.x;
    const oldY = this.y;
    const fdx = nx - oldX;
    const fdy = ny - oldY;
    if (fdx !== 0 || fdy !== 0) {
      this.facingX = fdx > 0 ? 1 : (fdx < 0 ? -1 : 0);
      this.facingY = fdy > 0 ? 1 : (fdy < 0 ? -1 : 0);
    }
    this.isPresidingOnDais = false;
    this._fishCastX = -1;
    this._fishCastY = -1;
    this.x = nx;
    this.y = ny;

    // v2.2.1a: Zero-allocation A <-> B ping-pong watchdog (tracks actual footsteps via _prev2X/_prev2Y without perturbing _prevX/_prevY)
    if (nx !== oldX || ny !== oldY) {
      if (nx === this._prev2X && ny === this._prev2Y) {
        this._oscCount = (this._oscCount || 0) + 1;
      } else {
        this._oscCount = 0;
      }
      this._prev2X = oldX;
      this._prev2Y = oldY;
      if (this.isImprisoned || /^(Peering through jail bars|Pacing in Town Jail|Locked in Town Jail|Peering through gaol bars|Pacing in Stone Gaol|Locked in Stone Gaol)/.test(this.action || '')) {
        this._oscCount = 0;
      }
      if (this._oscCount >= 4 && this._oscCount < 8) {
        this.avoidTileX = oldX;
        this.avoidTileY = oldY;
        this.avoidUntilTick = (world.tickCount || 0) + 90;
        this.journeyLock = null;
        this._targetX = -1;
        this._targetY = -1;
        // v2.5.3: Break mutual non-lethal brawl chase rings early before firing LOOP_WARN
        if (this.combatTargetId > 0 && (this.isNonLethalBrawl || this.isTavernBrawl)) {
          this.combatTargetId = 0;
          this.combatTimer = 0;
          this.isNonLethalBrawl = false;
          this.isTavernBrawl = false;
          this._lethalFightTargetId = 0;
          if (this.extendCd) this.extendCd(Sim.CD.TAVERN_BRAWL, (world.tickCount || 0) + 60);
        }
      }
      if (this._oscCount >= 8) {
        if (Sim.Logger && Sim.Logger.record) {
          const actLabel = this.action || 'Unknown';
          Sim.Logger.record('LOOP_WARN', `Ping-pong oscillation on ${this.name}: (${oldX},${oldY}) <-> (${nx},${ny}) during "${actLabel}"`, {
            npcId: this.id,
            a: [oldX, oldY],
            b: [nx, ny],
            action: actLabel,
            oscCount: this._oscCount
          }, world);
        }
        this._oscCount = 0;
        this.avoidTileX = oldX;
        this.avoidTileY = oldY;
        this.avoidUntilTick = (world.tickCount || 0) + 120;
        this._pendingFireX = -1;
        this._pendingFireY = -1;
        this._pendingFireKind = 0;
        this.extendCd(Sim.CD.FIRE_RETRY, (world.tickCount || 0) + 50);
        this._warmingTarget = null;
        this.journeyLock = null;
        this.patrolTarget = null;
        this.exitTarget = null;
        this._targetX = -1;
        this._targetY = -1;
        if (this.blacklistTarget) this.blacklistTarget(world, oldX, oldY, 120);
        if (this.clearActivityLock) this.clearActivityLock();
      }
    }
    const isFleet = this.hasTrait('fleet_footed');
    const isPathfinder = this.hasTrait('pathfinder');
    const packMult = isPathfinder ? 2.5 : 1.0;

    let snowDrag = 0;
    let onFastRoad = false;
    let onCobbleRoad = false;
    if (world.inBounds(nx, ny)) {
      const tile = world.grid[ny][nx];
      const idx = ny * world.w + nx;
      const roadKind = world.roadGrid ? world.roadGrid[idx] : 0;
      onCobbleRoad = roadKind === 2 || tile.type === T.COBBLE_ROAD || tile.type === T.PACKED_ROAD || tile.type === T.STONE_BRIDGE;
      onFastRoad = onCobbleRoad || roadKind === 1 || tile.isRoadDirt || tile.type === T.WOOD_BRIDGE;
      if (world.snowGrid) {
        const s = world.snowGrid[idx];
        // v1.1.8: Cobble Trade Roads (and Fleet-Footed) completely ignore deep-snow/mud wading slowdowns!
        if (s > 0.70 && !isFleet && !onCobbleRoad) snowDrag = 1;
        if (!tile.isIndoors && s > 0) {
          const minSlush = (tile.temp <= 0 && !onCobbleRoad) ? Math.min(s, 0.10) : 0;
          world.snowGrid[idx] = Math.max(minSlush, s - (onCobbleRoad ? 0.16 : 0.08) * packMult);
        }
      }
    }

    if (baseCooldown > 0) {
      const roadSpeed = ((onCobbleRoad || (isFleet && onFastRoad)) && baseCooldown >= 2) ? (baseCooldown - 1) : baseCooldown;
      this.moveCooldown = roadSpeed + snowDrag;
    }
  },

  forceUnstickSidestep(world) {
    const T = Sim.CONFIG.TILES;
    const cur = world.grid[this.y][this.x];

    // If stuck indoors, prioritize stepping toward or through the room's Wood Door!
    if (cur.isIndoors && cur.roomId > 0) {
      const room = world.getRoomById(cur.roomId);
      if (room && world.inBounds(room.doorX, room.doorY) && (this.x !== room.doorX || this.y !== room.doorY)) {
        const doorStep = this.findNextStepBFS(world, room.doorX, room.doorY, 18);
        if (doorStep && (doorStep.x !== this.x || doorStep.y !== this.y)) {
          this.commitFootstep(world, doorStep.x, doorStep.y, 1);
          return true;
        }
      }
      for (let i = 0; i < 4; i++) {
        const nx = this.x + DIRS_4[i][0];
        const ny = this.y + DIRS_4[i][1];
        if (world.inBounds(nx, ny) && Sim.isHouseDoorTile(world.grid[ny][nx].type) && this.canStepBetween(world, this.x, this.y, nx, ny)) {
          this.commitFootstep(world, nx, ny, 1);
          return true;
        }
      }
    }

    const start = Math.floor(Math.random() * 8);
    for (let k = 0; k < 8; k++) {
      const i = (start + k) & 7;
      const nx = this.x + DIRS_8[i][0];
      const ny = this.y + DIRS_8[i][1];
      if (this.canStepBetween(world, this.x, this.y, nx, ny)) {
        this.commitFootstep(world, nx, ny, 1);
        return true;
      }
    }
    return this.stepToSafeNeighbor(world);
  },

  _resetSpatialPace(world, act, tx, ty) {
    this._paceAction = act;
    this._paceTx = tx;
    this._paceTy = ty;
    this._paceMinX = this.x;
    this._paceMaxX = this.x;
    this._paceMinY = this.y;
    this._paceMaxY = this.y;
    this._paceStartTick = world.tickCount;
    this._paceMoves = 0;
  },

  // v1.2.2: Same-Action Spatial Oscillation Breaker — catches A <-> B tile pacing that never changes the action label!
  evaluateSpatialPacing(world, prevX, prevY) {
    if (!this.alive || !world) return false;
    const act = this.action || '';
    const tx = this._targetX;
    const ty = this._targetY;
    if (this.isSleeping || this._didStationaryWork || tx < 0 || ty < 0 ||
        /^(Fleeing|Fighting|Brawling|Chasing|Pursuing condemned|Cornered|Knocked down|Hunting spotted exile|Spotted|Retreating to Outlands|Pacing in Stone Gaol|Peering through gaol bars|Locked in Stone Gaol|Patrolling|Night watch|Visiting|Chatting|Watching|Courting|Shadowing|Learning)/.test(act)) {
      this._paceStartTick = -1;
      return false;
    }
    if (this._paceStartTick === undefined || this._paceStartTick < 0 ||
        act !== this._paceAction || tx !== this._paceTx || ty !== this._paceTy) {
      this._resetSpatialPace(world, act, tx, ty);
      return false;
    }
    // Arrived (Chebyshev <= 1) -> legitimately working at destination
    if (Math.abs(this.x - tx) <= 1 && Math.abs(this.y - ty) <= 1) {
      this._resetSpatialPace(world, act, tx, ty);
      return false;
    }
    if (this.x !== prevX || this.y !== prevY) this._paceMoves++;
    if (this.x < this._paceMinX) this._paceMinX = this.x;
    if (this.x > this._paceMaxX) this._paceMaxX = this.x;
    if (this.y < this._paceMinY) this._paceMinY = this.y;
    if (this.y > this._paceMaxY) this._paceMaxY = this.y;
    if ((this._paceMaxX - this._paceMinX) > 1 || (this._paceMaxY - this._paceMinY) > 1) {
      this._resetSpatialPace(world, act, tx, ty);
      return false;
    }
    if ((world.tickCount - this._paceStartTick) <= 30 || this._paceMoves < 2) return false;

    const dayTicks = 24 * Sim.CONFIG.TICKS_PER_HOUR;
    if (Sim.Logger) {
      Sim.Logger.record('LOOP_WARN', `Spatial pacing on ${this.name}: "${act}" confined to ${this._paceMaxX - this._paceMinX + 1}x${this._paceMaxY - this._paceMinY + 1} tiles for ${world.tickCount - this._paceStartTick} ticks -> target (${tx},${ty})`, {
        subtype: 'spatial_oscillation',
        npc: this.name,
        npcId: this.id,
        action: act,
        blockedTarget: [tx, ty],
        box: [this._paceMinX, this._paceMinY, this._paceMaxX, this._paceMaxY],
        spanTicks: world.tickCount - this._paceStartTick,
        moves: this._paceMoves,
        pos: [this.x, this.y]
      }, world);
    }
    this.blacklistTarget(world, tx, ty, dayTicks);
    this.blockAction(world, act, 120);
    if (this.homeProject) {
      const hp = this.homeProject;
      if (tx >= hp.x0 - 2 && tx <= hp.x0 + hp.w + 1 && ty >= hp.y0 - 2 && ty <= hp.y0 + hp.h + 1) {
        this.homeProject = null;
        this.homePlanCooldown = 60;
        if (this.clearWorkErrand) this.clearWorkErrand('home_project');
      }
    }
    this.journeyLock = null;
    this.exitTarget = null;
    if (this._errandDomain && this._errandDomain !== 'civic_gaol') this.clearWorkErrand();
    this.moveCooldown = Math.max(this.moveCooldown, 3);
    this._paceStartTick = -1;
    return true;
  },

  evaluateStuckWatchdog(world, prevX, prevY) {
    if (!this.alive || !world) return;
    if (this._targetX === null || this._targetY === null ||
        this._targetX === undefined || this._targetY === undefined ||
        !(this._targetX >= 0) || !(this._targetY >= 0) ||
        !world.inBounds(this._targetX, this._targetY)) {
      this.stuckTicks = 0;
      this._paceStartTick = -1;
      return;
    }
    if (this.x === this._targetX && this.y === this._targetY) {
      this.stuckTicks = 0;
      return;
    }
    if (this.evaluateSpatialPacing(world, prevX, prevY)) {
      this.stuckTicks = 0;
      return;
    }
    if (this.x !== prevX || this.y !== prevY || this.isSleeping || this._didStationaryWork) {
      this.stuckTicks = 0;
      return;
    }

    const isUrgent = this.hunger < 50 || this.warmth < 45;
    const isWalkingAction = this._targetX >= 0 ||
      /^(Heading|Foraging|Moving|Walking|Fetching|Hauling|Bringing|Taking|Stashing|Seeking|Going|Running|Retreating|Chasing|Stalking|Sneaking|Hurrying|Stepping|Joining|Placing|Checking)/.test(this.action);

    if (!isWalkingAction && !isUrgent) {
      this.stuckTicks = 0;
      return;
    }

    this.stuckTicks++;
    const limit = isUrgent ? 5 : 8;
    if (this.stuckTicks >= limit) {
      if (Sim.Logger) {
        Sim.Logger.record('PATH_WARN', `Watchdog unstuck ${this.name} at (${this.x},${this.y}) during "${this.action}" -> target (${this._targetX},${this._targetY})`, {
          npc: this.name,
          npcId: this.id,
          pos: [this.x, this.y],
          action: this.action,
          blockedTarget: [this._targetX, this._targetY],
          hunger: +this.hunger.toFixed(1),
          warmth: +this.warmth.toFixed(1),
          isIndoors: Boolean(world.grid[this.y][this.x].isIndoors),
          isExiled: this.isExiled
        }, world);
      }
      if (this._targetX >= 0 && this._targetY >= 0) {
        this.blacklistTarget(world, this._targetX, this._targetY, 150);
      }
      this.forceUnstickSidestep(world);
      this.stuckTicks = 0;
    }
  },

  blocksAnyDoorway(world, tx, ty) {
    for (let i = 0; i < 4; i++) {
      const nx = tx + DIRS_4[i][0];
      const ny = ty + DIRS_4[i][1];
      if (world.inBounds(nx, ny) && Sim.isAnyDoorTile(world.grid[ny][nx].type)) return true;
    }
    return false;
  },

  isBareInteriorFloorTile(tile) {
    if (!tile || !tile.isIndoors) return false;
    const T = Sim.CONFIG.TILES;
    const tp = tile.type;
    return tp === T.GRASS || tp === T.DIRT || tp === T.ASH || tp === T.WOOD_FLOOR || tp === T.STONE_FLOOR;
  },

  countRoomBareFloors(world, roomId) {
    if (!world || !roomId || roomId <= 0) return 0;
    const rm = world.getRoomById ? world.getRoomById(roomId) : null;
    if (!rm) return 0;
    let count = 0;
    for (let y = rm.minY; y <= rm.maxY; y++) {
      for (let x = rm.minX; x <= rm.maxX; x++) {
        const gt = world.grid[y] && world.grid[y][x];
        if (gt && gt.roomId === roomId && this.isBareInteriorFloorTile(gt)) {
          count++;
        }
      }
    }
    return count;
  },

  // v1.3.1: Enforce doorway mat clearance (manhattanDist === 1) + >= 4 bare interior floor tiles reserve
  canPlaceInteriorPropAt(world, tx, ty, isSolid = false, minBareFloorReserve = 4) {
    if (!world || !world.inBounds(tx, ty)) return false;
    const t = world.grid[ty][tx];
    if (!t || !t.isIndoors || t.roomId <= 0 || t.onFire) return false;
    if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(tx, ty)) return false;
    if (!this.isBareInteriorFloorTile(t)) return false;
    if (this.blocksAnyDoorway(world, tx, ty)) return false;
    if (this.countRoomBareFloors(world, t.roomId) <= minBareFloorReserve) return false;
    if (this.wouldBlockRoomDoorEgress(world, tx, ty, isSolid)) return false;
    // v2.9.6: Preserve 1-tile interior walkway lanes & avoid choking narrow corridor bottlenecks
    if (isSolid || true) {
      const checkN = (nx, ny) => {
        if (!world.inBounds(nx, ny)) return 1; // blocked
        const nt = world.grid[ny][nx];
        if (!nt) return 1;
        if (Sim.isAnyDoorTile(nt.type)) return 2; // open lane
        if (Sim.isSolidWallTile(nt.type) || !this.isPassableForPath(nt)) return 1;
        return nt.isIndoors ? 2 : 1;
      };
      const nSt = checkN(tx, ty - 1);
      const sSt = checkN(tx, ty + 1);
      const eSt = checkN(tx + 1, ty);
      const wSt = checkN(tx - 1, ty);
      if ((nSt === 1 && sSt === 1 && eSt === 2 && wSt === 2) ||
          (eSt === 1 && wSt === 1 && nSt === 2 && sSt === 2)) {
        return false;
      }
    }
    return true;
  },

  // v1.3.0: Guarantee 4x4 (2x2 interior) & annex rooms never trap doorway egress into a 1-tile airlock!
  wouldBlockRoomDoorEgress(world, tx, ty, isSolid = false) {
    if (this.blocksAnyDoorway(world, tx, ty)) return true;
    if (!isSolid || !world || !world.inBounds(tx, ty)) return false;
    const targetTile = world.grid[ty][tx];
    const rmId = targetTile.roomId || 0;
    if (rmId <= 0) return false;
    const rm = world.getRoomById ? world.getRoomById(rmId) : null;
    if (!rm) return false;

    const minY = Math.max(1, rm.minY - 1);
    const maxY = Math.min(world.h - 2, rm.maxY + 1);
    const minX = Math.max(1, rm.minX - 1);
    const maxX = Math.min(world.w - 2, rm.maxX + 1);

    // Count walkable interior tiles in this room (excluding candidate (tx, ty)) and ensure all remain reachable from room doors
    let walkableCount = 0;
    let doorCount = 0;
    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;
    let head = 0;
    let tail = 0;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (x === tx && y === ty) continue;
        const gt = world.grid[y][x];
        if (gt.isIndoors && gt.roomId === rmId && this.isPassableForPath(gt)) {
          walkableCount++;
        } else if (gt.type.isDoor && (gt.doorRoomId === rmId || gt.doorRoomIdB === rmId)) {
          doorCount++;
          const dIdx = y * world.w + x;
          if (sg[dIdx] !== stamp) {
            sg[dIdx] = stamp;
            qx[tail] = x;
            qy[tail] = y;
            tail++;
          }
        }
      }
    }
    if (walkableCount < 2) return true;
    if (doorCount === 0) return false;

    let reachedFloors = 0;
    while (head < tail && head < 120) {
      const cx = qx[head];
      const cy = qy[head];
      head++;
      for (let i = 0; i < 4; i++) {
        const nx = cx + DIRS_4[i][0];
        const ny = cy + DIRS_4[i][1];
        if (nx === tx && ny === ty) continue;
        if (!world.inBounds(nx, ny)) continue;
        const nIdx = ny * world.w + nx;
        if (sg[nIdx] === stamp) continue;
        const nt = world.grid[ny][nx];
        if (nt.isIndoors && nt.roomId === rmId && this.isPassableForPath(nt)) {
          sg[nIdx] = stamp;
          qx[tail] = nx;
          qy[tail] = ny;
          tail++;
          reachedFloors++;
        }
      }
    }
    return reachedFloors < walkableCount;
  },

  // v1.3.0: Escape Watchdog — if a fleeing/exiled NPC stays stuck inside a <= 2x2 box for > 25 ticks, eject cleanly & unify retreat state!
  evaluateEscapeWatchdog(world, log = null) {
    if (!this.alive || !world || this.isOffMap || this.inOutlands) return false;
    const act = this.action || '';
    const cur = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    const trappedInsideWhileExiled = Boolean(this.isExiled && cur && (cur.isIndoors || cur.type.isDoor));
    const fleeingOrExiting = (this.isExiled && (this.fleeingToOutlands || !this.exileMission || this.exileMission.completed || trappedInsideWhileExiled)) ||
                             Boolean(this.fleeingToOutlands) ||
                             this._activeIntentTag === 'exile_retreat';
    if (!fleeingOrExiting) {
      this._escBoxTicks = 0;
      return false;
    }

    if (this._escBoxTicks === undefined || this._escBoxTicks === 0) {
      this._escBoxTicks = 0;
      this._escMinX = this.x;
      this._escMaxX = this.x;
      this._escMinY = this.y;
      this._escMaxY = this.y;
    } else {
      if (this.x < this._escMinX) this._escMinX = this.x;
      if (this.x > this._escMaxX) this._escMaxX = this.x;
      if (this.y < this._escMinY) this._escMinY = this.y;
      if (this.y > this._escMaxY) this._escMaxY = this.y;
    }

    if ((this._escMaxX - this._escMinX) > 1 || (this._escMaxY - this._escMinY) > 1) {
      this._escMinX = this.x;
      this._escMaxX = this.x;
      this._escMinY = this.y;
      this._escMaxY = this.y;
      this._escBoxTicks = 0;
      return false;
    }

    this._escBoxTicks = (this._escBoxTicks || 0) + 1;
    if (this._escBoxTicks <= 25) return false;

    this._escBoxTicks = 0;
    this._escEjectCount = (this._escEjectCount || 0) + 1;
    const isTrulyExiled = Boolean(this.isExiled || this.isCondemned);
    const ub = world.unlockedBounds || { minX: 0, maxX: world.w - 1, minY: 0, maxY: world.h - 1 };
    const nearEdge = this.x <= (ub.minX | 0) + 2 || this.x >= (ub.maxX | 0) - 3 ||
                     this.y <= (ub.minY | 0) + 2 || this.y >= (ub.maxY | 0) - 3;
    if (isTrulyExiled && (nearEdge || this._escEjectCount >= 3)) {
      if (world.enterOutlands) {
        world.enterOutlands(this, log);
        return true;
      }
    }
    if (world.ejectNpcToClearExterior && world.ejectNpcToClearExterior(this, isTrulyExiled)) {
      if (isTrulyExiled) {
        this.fleeingToOutlands = true;
        this.action = 'Retreating to Outlands';
      } else {
        this.fleeTarget = null;
        this.fleeingToOutlands = false;
        this.action = 'Stepping clear of skirmish';
      }
      return true;
    }
    if (!isTrulyExiled) {
      this.fleeTarget = null;
      this.fleeingToOutlands = false;
    }
    return false;
  },

  findNearestReachableStorage(world, maxRadius, predicate) {
    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;
    const st = Sim._st;

    let head = 0;
    let tail = 0;
    sg[this.y * world.w + this.x] = stamp;
    qx[tail] = this.x;
    qy[tail] = this.y;
    st[tail] = 0;
    tail++;

    const avoidTown = this.isExiled && !this.canExileApproachTown(world, this._npcs);

    const visitCap = maxRadius > 48 ? Math.min(3600, qx.length) : (maxRadius > 32 ? Math.min(2800, qx.length) : 1400);
    while (head < tail && head < visitCap) {
      const cx = qx[head];
      const cy = qy[head];
      const steps = st[head];
      head++;

      const curTile = world.grid[cy][cx];
      if (!curTile.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(cx, cy)) &&
          curTile.type.isStorage && !curTile.onFire &&
          !(curTile.isIndoors && curTile.roomId > 0 && !this.hasTrait('bloodthirsty') && world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(curTile.roomId)) &&
          !this.isTargetBlacklisted(world, cx, cy) &&
          (!avoidTown || world.minDistToClanTown(cx, cy) >= 16) &&
          predicate(curTile, cx, cy)) {
        return { x: cx, y: cy };
      }
      if (steps >= maxRadius) continue;

      for (let i = 0; i < 4; i++) {
        const nx = cx + DIRS_4[i][0];
        const ny = cy + DIRS_4[i][1];
        if (!world.inBounds(nx, ny)) continue;
        const idx = ny * world.w + nx;
        if (sg[idx] === stamp) continue;

        const t = world.grid[ny][nx];
        if (this.isPassableForPath(t)) {
          sg[idx] = stamp;
          qx[tail] = nx;
          qy[tail] = ny;
          st[tail] = steps + 1;
          tail++;
        }
      }
    }
    return null;
  },

  countReachableTiles(world, startX, startY, limit, blockX = -1, blockY = -1) {
    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;

    let head = 0;
    let tail = 0;
    sg[startY * world.w + startX] = stamp;
    qx[tail] = startX;
    qy[tail] = startY;
    tail++;

    while (head < tail && tail < limit) {
      const cx = qx[head];
      const cy = qy[head];
      head++;

      for (let i = 0; i < 4; i++) {
        const nx = cx + DIRS_4[i][0];
        const ny = cy + DIRS_4[i][1];
        if (!world.inBounds(nx, ny)) continue;
        if (nx === blockX && ny === blockY) continue;
        const idx = ny * world.w + nx;
        if (sg[idx] === stamp) continue;

        const tile = world.grid[ny][nx];
        if (this.isPassableForPath(tile)) {
          sg[idx] = stamp;
          qx[tail] = nx;
          qy[tail] = ny;
          tail++;
          if (tail >= limit) break;
        }
      }
    }
    return tail;
  },

  checkAndEscapeTrap(world, log) {
    if (this.isImprisoned) return false;
    const T = Sim.CONFIG.TILES;
    if (this.countReachableTiles(world, this.x, this.y, 9) >= 8) return false;

    for (let i = 0; i < 8; i++) {
      const nx = this.x + DIRS_8[i][0];
      const ny = this.y + DIRS_8[i][1];
      if (!world.inBounds(nx, ny)) continue;
      if (world.gaolEstateId > 0 && world.structureEstateGrid && world.structureEstateGrid[ny * world.w + nx] === world.gaolEstateId) {
        continue;
      }
      const t = world.grid[ny][nx];
      if (Sim.isSolidWallTile(t.type)) {
        if (this.freeCarrySpace() > 0) {
          if (t.type === T.HARDWOOD_WALL) this.inventory.hardwood = (this.inventory.hardwood || 0) + 1;
          else if (t.type === T.ASHLAR_WALL) this.inventory.ashlar = (this.inventory.ashlar || 0) + 1;
          else if (t.type === T.WOOD_WALL) this.inventory.wood += 1;
          else this.inventory.stone += 1;
        }
        world.setTile(nx, ny, T.DIRT);
        this.action = 'Cleared doorway to escape!';
        this.say('Boxed myself in! Knocking a gap!', 'eureka', true);
        if (log) log(`${this.name} dismantled a wall at (${nx},${ny}) after getting boxed in.`, 'build', { pos: [nx, ny], npcId: this.id });
        this.moveCooldown = 3;
        return true;
      }
    }
    return false;
  },

  wouldTrapAnyone(world, buildX, buildY) {
    return this.countReachableTiles(world, this.x, this.y, 9, buildX, buildY) < 8;
  },

  isValidBridgeBankTile(world, x, y) {
    if (!world || !world.inBounds(x, y)) return false;
    const T = Sim.CONFIG.TILES;
    const tile = world.grid[y][x];
    if (!tile || tile.isIndoors || tile.onFire || tile.temp >= 90) return false;
    if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(x, y)) return false;
    const tp = tile.type;
    if (tp === T.WATER || tp === T.WOOD_BRIDGE || tp === T.STONE_BRIDGE) return false;
    if (tp.isDoor || (world.isEnclosureBarrier && world.isEnclosureBarrier(tp))) return false;
    if (world.isHardNaturalObstacle && world.isHardNaturalObstacle(tp)) return false;
    if (tp.isStorage || tp.isLamp || tp === T.CAMPFIRE || tp === T.HEARTH || tp === T.BLOOMERY ||
        tp === T.ANVIL || tp === T.ARMORY_RACK || tp === T.FORGE_LEDGER || tp === T.MEMORIAL ||
        tp === T.CROP_PLOT || tp === T.LIVESTOCK_PADDOCK || tp === T.MORGUE_SLAB ||
        tp === T.SEED_LEDGER || tp === T.CASE_LEDGER || tp === T.BREWING_VAT ||
        tp === T.TAVERN_TABLE || tp === T.BAR_COUNTER) {
      return false;
    }
    return tp === T.GRASS || tp === T.DIRT || tp === T.COBBLE_ROAD || tp === T.ASH ||
           tp === T.BERRY_BUSH || tp === T.TREE;
  },

  findRiverBridgeSpot(world) {
    if (this.bridgeScanCooldown > 0) return null;
    this.bridgeScanCooldown = 35;
    if (!world || !world.grid) return null;

    const T = Sim.CONFIG.TILES;
    const W = world.w;
    const H = world.h;
    const useHomeAnchor = this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY) && Math.abs(this.houseX - this.x) <= 26;
    const centerX = useHomeAnchor ? Math.round((this.x + this.houseX) * 0.5) : this.x;
    const centerY = useHomeAnchor ? Math.round((this.y + this.houseY) * 0.5) : this.y;
    const minCX = Math.max(2, centerX - 18);
    const maxCX = Math.min(W - 3, centerX + 18);
    const minCY = Math.max(2, centerY - 18);
    const maxCY = Math.min(H - 3, centerY + 18);

    const hasBridgeNear = (mx, my, rad = 10) => {
      const x0 = Math.max(0, mx - rad);
      const x1 = Math.min(W - 1, mx + rad);
      const y0 = Math.max(0, my - rad);
      const y1 = Math.min(H - 1, my + rad);
      for (let by = y0; by <= y1; by++) {
        const row = world.grid[by];
        for (let bx = x0; bx <= x1; bx++) {
          const tt = row[bx].type;
          if (tt === T.WOOD_BRIDGE || tt === T.STONE_BRIDGE) return true;
        }
      }
      return false;
    };

    let bestSpot = null;
    let bestScore = -99999;

    const evalSpan = (axis, wStartX, wStartY, wEndX, wEndY, dirX, dirY, span) => {
      const nearX = wStartX - dirX;
      const nearY = wStartY - dirY;
      const farX = wEndX + dirX;
      const farY = wEndY + dirY;
      if (!this.isValidBridgeBankTile(world, nearX, nearY)) return;
      if (!this.isValidBridgeBankTile(world, farX, farY)) return;

      const midX = (wStartX + wEndX) >> 1;
      const midY = (wStartY + wEndY) >> 1;
      if (hasBridgeNear(midX, midY, 10)) return;

      const nearAppX = nearX - dirX;
      const nearAppY = nearY - dirY;
      const farAppX = farX + dirX;
      const farAppY = farY + dirY;
      if (!world.inBounds(nearAppX, nearAppY) || !world.inBounds(farAppX, farAppY)) return;
      const naType = world.grid[nearAppY][nearAppX].type;
      const faType = world.grid[farAppY][farAppX].type;
      if (naType === T.WATER || (world.isEnclosureBarrier && world.isEnclosureBarrier(naType)) ||
          (world.isHardNaturalObstacle && world.isHardNaturalObstacle(naType))) return;
      if (faType === T.WATER || (world.isEnclosureBarrier && world.isEnclosureBarrier(faType)) ||
          (world.isHardNaturalObstacle && world.isHardNaturalObstacle(faType))) return;

      const nearTp = world.grid[nearY][nearX].type;
      const farTp = world.grid[farY][farX].type;
      const foliagePen = ((nearTp === T.TREE || nearTp === T.BERRY_BUSH) ? 3 : 0) +
                         ((farTp === T.TREE || farTp === T.BERRY_BUSH) ? 3 : 0);
      const roadBonus = (world.roadGrid && (world.roadGrid[nearY * W + nearX] > 0 || world.roadGrid[nearAppY * W + nearAppX] > 0)) ? 6 : 0;
      const spanBonus = span >= 2 ? 4 : 0;
      const distPen = Math.abs(nearX - this.x) * 0.9 + Math.abs(nearY - this.y) * 0.9 + span * 1.5;
      const score = 100 + roadBonus + spanBonus - foliagePen - distPen;
      if (score <= bestScore) return;

      const onNearBank = (this.x === nearX && this.y === nearY);
      if (!onNearBank && !this.findNextStepBFS(world, nearX, nearY, 52)) return;

      bestScore = score;
      bestSpot = {
        x: wStartX,
        y: wStartY,
        dirX,
        dirY,
        axis,
        nearX,
        nearY,
        farX,
        farY,
        ticksSpent: 0
      };
    };

    // 1. Scan North-South spans (crossing East-West water)
    for (let cx = minCX; cx <= maxCX; cx++) {
      let y = minCY;
      while (y <= maxCY) {
        if (world.grid[y][cx].type !== T.WATER) { y++; continue; }
        const nY = y;
        while (y < H - 1 && world.grid[y + 1][cx].type === T.WATER) y++;
        const sY = y;
        const span = sY - nY + 1;
        if (span >= 1 && span <= 5) {
          const builderIsNorth = (this.y < nY) ? true : ((this.y > sY) ? false : ((this.y - nY) <= (sY - this.y)));
          if (builderIsNorth) {
            evalSpan('ns', cx, nY, cx, sY, 0, 1, span);
          } else {
            evalSpan('ns', cx, sY, cx, nY, 0, -1, span);
          }
        }
        y++;
      }
    }

    // 2. Scan East-West spans (crossing North-South water)
    for (let ry = minCY; ry <= maxCY; ry++) {
      let x = minCX;
      while (x <= maxCX) {
        if (world.grid[ry][x].type !== T.WATER) { x++; continue; }
        const wX = x;
        while (x < W - 1 && world.grid[ry][x + 1].type === T.WATER) x++;
        const eX = x;
        const span = eX - wX + 1;
        if (span >= 1 && span <= 5) {
          const builderIsWest = (this.x < wX) ? true : ((this.x > eX) ? false : ((this.x - wX) <= (eX - this.x)));
          if (builderIsWest) {
            evalSpan('ew', wX, ry, eX, ry, 1, 0, span);
          } else {
            evalSpan('ew', eX, ry, wX, ry, -1, 0, span);
          }
        }
        x++;
      }
    }

    return bestSpot;
  },

  workOnBridge(world, log) {
    const T = Sim.CONFIG.TILES;
    if (!this.bridgeTarget) return false;
    const emitLog = typeof log === 'function' ? log : (world.log || null);

    const bt = this.bridgeTarget;
    const dX = bt.dirX || 0;
    const dY = bt.dirY !== undefined ? bt.dirY : (dX === 0 ? 1 : 0);
    bt.ticksSpent = (bt.ticksSpent || 0) + 1;
    if (bt.ticksSpent > 360 || !world.inBounds(bt.x, bt.y)) {
      this.bridgeTarget = null;
      return false;
    }

    for (let stepGuard = 0; stepGuard < 6; stepGuard++) {
      if (!world.inBounds(bt.x, bt.y) || world.grid[bt.y][bt.x].type === T.WATER) break;
      bt.x += dX;
      bt.y += dY;
    }

    if (!world.inBounds(bt.x, bt.y) || world.grid[bt.y][bt.x].type !== T.WATER) {
      if (world.inBounds(bt.x, bt.y)) {
        const landTp = world.grid[bt.y][bt.x].type;
        if ((landTp === T.TREE || landTp === T.BERRY_BUSH) && world.harvestAndClearObstructingResourceNode) {
          world.harvestAndClearObstructingResourceNode(bt.x, bt.y, T.DIRT, 0);
        }
      }
      this.say('Bridge is done—no more swimming in January!', 'eureka', true);
      if (emitLog) emitLog(`${this.name} finished bridging the water near (${this.x},${this.y})!`, 'build', { pos: [this.x, this.y], npcId: this.id });
      this.bridgeTarget = null;
      return false;
    }

    // Abort if far landing became obstructed by a solid wall or unharvestable hard obstacle mid-project
    const farX = bt.farX !== undefined ? bt.farX : bt.x;
    const farY = bt.farY !== undefined ? bt.farY : bt.y;
    if (world.inBounds(farX, farY) && !this.isValidBridgeBankTile(world, farX, farY)) {
      this.bridgeTarget = null;
      return false;
    }

    const isMasterMason = this.hasTrait('master_mason');
    const isMasonOrMaster = isMasterMason || this.calling === 'Mason';
    let useStone = !bt.forceWood && (
      isMasterMason ||
      (this.calling === 'Mason' && (this.inventory.stone >= 2 || ((world.stats && world.stats.storedStone) || 0) >= 4)) ||
      (this.memory.rotAwareness >= (isMasonOrMaster ? 0.25 : 0.45) && (this.dna.caution > 0.4 || isMasonOrMaster))
    );

    const ensureBridgeSlots = (keepKey, needSlots) => {
      if (this.freeCarrySpace() >= needSlots) return;
      const dropOrder = ['berries', 'rations', 'wood', 'stone', 'ore', 'hardwood', 'ashlar'];
      for (let i = 0; i < dropOrder.length && this.freeCarrySpace() < needSlots; i++) {
        const k = dropOrder[i];
        if (k === keepKey) continue;
        const minKeep = (k === 'berries' || k === 'rations') ? 1 : 0;
        while ((this.inventory[k] || 0) > minKeep && this.freeCarrySpace() < needSlots) {
          this.inventory[k]--;
        }
      }
    };

    if (useStone && (this.inventory.stone || 0) < 2) {
      const needS = 2 - (this.inventory.stone || 0);
      ensureBridgeSlots('stone', needS);
      if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', needS, 30)) {
        return true;
      }
      if (this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for bridge', emitLog, true, 38)) {
        return true;
      }
      // Fallback cleanly to wooden bridge planks if no quarry/stone depot exists on this river bank!
      bt.forceWood = true;
      useStone = false;
    }
    if (!useStone && (this.inventory.wood || 0) < 2) {
      const needW = 2 - (this.inventory.wood || 0);
      ensureBridgeSlots('wood', needW);
      if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', needW, 30)) {
        return true;
      }
      if (this.seekAndHarvest(world, T.TREE, 'Chopping planks for bridge', emitLog, true, 38)) {
        return true;
      }
      this.bridgeTarget = null;
      return false;
    }

    // Clear near-bank tree/bush if standing next to it before stepping onto bridgehead
    const prevX = bt.x - dX;
    const prevY = bt.y - dY;
    if (world.inBounds(prevX, prevY)) {
      const prevTp = world.grid[prevY][prevX].type;
      if ((prevTp === T.TREE || prevTp === T.BERRY_BUSH) && (Math.abs(prevX - this.x) + Math.abs(prevY - this.y)) <= 1) {
        if (world.harvestAndClearObstructingResourceNode) {
          world.harvestAndClearObstructingResourceNode(prevX, prevY, T.DIRT, 0);
        } else {
          world.setTile(prevX, prevY, T.DIRT);
        }
      }
    }

    if (world.isTileUnlocked && !world.isTileUnlocked(bt.x, bt.y)) { this.bridgeTarget = null; return false; }
    const dist = Math.abs(bt.x - this.x) + Math.abs(bt.y - this.y);
    if (dist === 1) {
      if (useStone && this.inventory.stone >= 2) {
        world.setTile(bt.x, bt.y, T.STONE_BRIDGE, null, this);
        if (isMasonOrMaster) {
          world.grid[bt.y][bt.x].integrity = Math.round(T.STONE_BRIDGE.maxIntegrity * 1.35);
        }
        this.inventory.stone -= 2;
        this.action = 'Laying stone causeway!';
        if (!this.milestones.bridge) {
          this.milestones.bridge = true;
          this.say('Spanning the river with solid stone!', 'eureka', true);
          if (emitLog) emitLog(`${this.name} started laying a stone bridge across the water at (${bt.x},${bt.y})!`, 'build', { pos: [bt.x, bt.y], npcId: this.id });
        }
      } else if (this.inventory.wood >= 2) {
        world.setTile(bt.x, bt.y, T.WOOD_BRIDGE, null, this);
        if (isMasonOrMaster) {
          world.grid[bt.y][bt.x].integrity = Math.round(T.WOOD_BRIDGE.maxIntegrity * 1.25);
        }
        this.inventory.wood -= 2;
        this.action = 'Building wooden bridge!';
        if (!this.milestones.bridge) {
          this.milestones.bridge = true;
          this.say('Building a bridge across the river!', 'eureka', true);
          if (emitLog) emitLog(`${this.name} started constructing a bridge across the water at (${bt.x},${bt.y})!`, 'build', { pos: [bt.x, bt.y], npcId: this.id });
        }
      }

      this.x = bt.x;
      this.y = bt.y;
      const nextX = bt.x + dX;
      const nextY = bt.y + dY;
      if (world.inBounds(nextX, nextY) && (!world.isTileUnlocked || world.isTileUnlocked(nextX, nextY)) && world.grid[nextY][nextX].type === T.WATER) {
        this.bridgeTarget = {
          x: nextX, y: nextY, dirX: dX, dirY: dY, axis: bt.axis || (dX !== 0 ? 'ew' : 'ns'),
          nearX: bt.nearX, nearY: bt.nearY, farX: bt.farX, farY: bt.farY,
          forceWood: Boolean(bt.forceWood), ticksSpent: 0
        };
      } else {
        if (world.inBounds(nextX, nextY)) {
          const farLandTp = world.grid[nextY][nextX].type;
          if ((farLandTp === T.TREE || farLandTp === T.BERRY_BUSH) && world.harvestAndClearObstructingResourceNode) {
            world.harvestAndClearObstructingResourceNode(nextX, nextY, T.DIRT, 0);
          }
        }
        this.addJournal(world, 'Bridged the river crossing');
        this.prideTimer = 220;
        this.say('Made it across the water!', 'eureka', true);
        if (emitLog) emitLog(`${this.name} connected a full bridge to the far bank at (${bt.x},${bt.y})!`, 'build', { pos: [bt.x, bt.y], npcId: this.id });
        this.bridgeTarget = null;
      }
      this._didStationaryWork = true;
      this.moveCooldown = 5;
      return true;
    }

    if (!this.moveAdjacentTo(world, bt.x, bt.y)) {
      this.bridgeTarget = null;
      return false;
    }
    this.action = 'Heading to bridge site';
    return true;
  },

  // v1.9.0a: O(1) private-property avoidance for ambient Commonfolk (keeps them on roads, bridges, riverbanks & commons)
  isPrivatePropertyForCommonfolk(world, gx, gy) {
    if (!this.isCommonfolk || !world || !world.inBounds(gx, gy)) return false;
    if ((this._actLockDomain === 'herb_delivery' && world.tickCount < (this._actLockUntil || 0)) ||
        (this._errandDomain === 'clear_marked' && world.tickCount < (this._errandUntil || 0))) {
      return false;
    }
    const idx = gy * world.w + gx;
    if (world.roadGrid && world.roadGrid[idx] > 0) return false;
    if (world._commonfolkPrivateGrid) {
      return world._commonfolkPrivateGrid[idx] !== 0;
    }
    const lotEid = world.lotEstateGrid ? world.lotEstateGrid[idx] : 0;
    const structEid = world.structureEstateGrid ? world.structureEstateGrid[idx] : 0;
    const eid = structEid > 0 ? structEid : lotEid;
    if (eid <= 0) return false;
    const eObj = world._estateById ? world._estateById[eid] : null;
    return !(eObj && (eObj.isTavern || eObj.isGaol || eObj.isBoardingHall));
  },

  // v1.1.6 / v1.1.8: O(1) zero-allocation check whether (gx, gy) lies inside a feuding rival household's 2-tile Homestead Yard (exempting Public Right-of-Way roads!)
  isRivalTurfYardTile(world, gx, gy) {
    if (!this._hasFeudEstates || !world || !world.lotEstateGrid) return false;
    const idx = gy * world.w + gx;
    if (world.roadGrid && world.roadGrid[idx] > 0) return false; // Public Right-of-Way!
    const lotEid = world.lotEstateGrid[idx];
    if (lotEid <= 0 || lotEid === this._myEstateIdCached) return false;
    if (this._myEstateIdCached > 0 && world.structureEstateGrid && world.structureEstateGrid[idx] === this._myEstateIdCached) {
      return false;
    }
    return lotEid === this._feudEst0 || lotEid === this._feudEst1 || lotEid === this._feudEst2 || lotEid === this._feudEst3;
  },

  _findNextStepUnweightedBFS(world, tx, ty, maxRadius, avoidRivalYards, nodeCap, requireLitNight = false, adjacentOnly = false) {
    const targetTile = world.grid[ty][tx];
    const targetPassable = this.isPassableForPath(targetTile);
    const stopAdjacent = adjacentOnly || !targetPassable;
    const curStart = world.grid[this.y] && world.grid[this.y][this.x];
    const startExiting = Boolean(curStart && (curStart.isIndoors || curStart.type.isDoor));
    const lg = (requireLitNight && !startExiting) ? world.lightGrid : null;

    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;
    const fx = Sim._fx;
    const fy = Sim._fy;
    const st = Sim._st;

    let head = 0;
    let tail = 0;
    sg[this.y * world.w + this.x] = stamp;

    for (let i = 0; i < 8; i++) {
      const nx = this.x + DIRS_8[i][0];
      const ny = this.y + DIRS_8[i][1];
      if (this.canStepBetween(world, this.x, this.y, nx, ny)) {
        if (!stopAdjacent && nx === tx && ny === ty) return { x: nx, y: ny };
        if (stopAdjacent && (Math.abs(nx - tx) + Math.abs(ny - ty) === 1)) {
          return { x: nx, y: ny };
        }
        if (avoidRivalYards && !startExiting && this.isRivalTurfYardTile(world, nx, ny)) continue;
        const nIdx = ny * world.w + nx;
        if (lg && lg[nIdx] === 0 && !world.grid[ny][nx].isIndoors) continue;
        sg[nIdx] = stamp;
        qx[tail] = nx;
        qy[tail] = ny;
        fx[tail] = nx;
        fy[tail] = ny;
        st[tail] = 1;
        tail++;
      }
    }

    while (head < tail && head < nodeCap) {
      const cx = qx[head];
      const cy = qy[head];
      const firstX = fx[head];
      const firstY = fy[head];
      const steps = st[head];
      head++;

      if (stopAdjacent && (Math.abs(cx - tx) + Math.abs(cy - ty) === 1)) {
        return { x: firstX, y: firstY };
      }
      if (steps >= maxRadius) continue;

      for (let i = 0; i < 8; i++) {
        const nx = cx + DIRS_8[i][0];
        const ny = cy + DIRS_8[i][1];
        if (!world.inBounds(nx, ny)) continue;
        if (Math.abs(nx - this.x) > maxRadius || Math.abs(ny - this.y) > maxRadius) continue;
        const idx = ny * world.w + nx;
        if (sg[idx] === stamp) continue;

        if (this.canStepBetween(world, cx, cy, nx, ny)) {
          if (!stopAdjacent && nx === tx && ny === ty) return { x: firstX, y: firstY };
          if (stopAdjacent && (Math.abs(nx - tx) + Math.abs(ny - ty) === 1)) {
            return { x: firstX, y: firstY };
          }
          if (avoidRivalYards && this.isRivalTurfYardTile(world, nx, ny)) continue;
          if (lg && lg[idx] === 0 && !world.grid[ny][nx].isIndoors) continue;
          sg[idx] = stamp;
          qx[tail] = nx;
          qy[tail] = ny;
          fx[tail] = firstX;
          fy[tail] = firstY;
          st[tail] = steps + 1;
          tail++;
        }
      }
    }
    if (world.setLastPathFail) {
      const reason = (head < tail) ? 'budget_exceeded' : 'exhausted';
      world.setLastPathFail(this, tx, ty, adjacentOnly, reason, head, nodeCap);
    }
    return null;
  },

  _findNextStepBFSPass(world, tx, ty, maxRadius, avoidRivalYards, nodeCap, requireLitNight = false, adjacentOnly = false) {
    const T = Sim.CONFIG.TILES;
    const W = world.w;
    const targetTile = world.grid[ty][tx];
    const targetPassable = this.isPassableForPath(targetTile);
    const stopAdjacent = adjacentOnly || !targetPassable;

    // Fast O(1) rejection before allocating/expanding any BFS queue
    if (!stopAdjacent) {
      if (world.isTileUnlocked && !world.isTileUnlocked(tx, ty)) {
        if (world.setLastPathFail) world.setLastPathFail(this, tx, ty, adjacentOnly, 'frontier_locked', 0, nodeCap);
        return null;
      }
      if (!targetPassable) {
        if (world.setLastPathFail) world.setLastPathFail(this, tx, ty, adjacentOnly, 'goal_solid', 0, nodeCap);
        return null;
      }
    } else {
      let hasPassableAdj = false;
      let hasUnlockedAdj = false;
      for (let i = 0; i < 4; i++) {
        const ax = tx + DIRS_4[i][0];
        const ay = ty + DIRS_4[i][1];
        if (!world.inBounds(ax, ay)) continue;
        if (world.isTileUnlocked && !world.isTileUnlocked(ax, ay)) continue;
        hasUnlockedAdj = true;
        if (this.isPassableForPath(world.grid[ay][ax])) {
          hasPassableAdj = true;
          break;
        }
      }
      if (!hasPassableAdj) {
        if (world.setLastPathFail) world.setLastPathFail(this, tx, ty, adjacentOnly, hasUnlockedAdj ? 'goal_solid' : 'frontier_locked', 0, nodeCap);
        return null;
      }
    }

    // Fast-path for short/medium radii when no worn roads, deep snow, or sneaking exile shadow-preference apply; for long valley-wide radii (>24), directional A* reaches targets in ~35 nodes!
    const hasRoads = world.stats && ((world.stats.dirtPaths || 0) > 0 || (world.stats.cobbleRoads || 0) > 0);
    const hasCairns = Boolean(world._activeCairns && world._activeCairns.length > 0);
    const hasDeepSnow = (world.snowCover || 0) > 0.25;
    const exileAvoidLight = Boolean(this.isExiled && !this.fleeingToOutlands && world.lightGrid);
    if (!hasRoads && !hasCairns && !hasDeepSnow && !exileAvoidLight && maxRadius <= 24) {
      return this._findNextStepUnweightedBFS(world, tx, ty, maxRadius, avoidRivalYards, nodeCap, requireLitNight, adjacentOnly);
    }

    const curStart = world.grid[this.y] && world.grid[this.y][this.x];
    const startExiting = Boolean(curStart && (curStart.isIndoors || curStart.type.isDoor));
    const lg = (requireLitNight && !startExiting) ? world.lightGrid : null;
    const rawLg = exileAvoidLight ? world.lightGrid : null;
    const rg = world.roadGrid;
    const hasClearMarkedBypass = (this._actLockDomain === 'herb_delivery' && world.tickCount < (this._actLockUntil || 0)) ||
                                 (this._errandDomain === 'clear_marked' && world.tickCount < (this._errandUntil || 0));
    const cfPrivG = (!hasClearMarkedBypass && this.isCommonfolk && world._commonfolkPrivateGrid) ? world._commonfolkPrivateGrid : null;
    const snowG = hasDeepSnow ? world.snowGrid : null;
    const isFleet = this.hasTrait('fleet_footed');
    const hasAvoid = this.avoidTileX >= 0 && world.tickCount < (this.avoidUntilTick || 0);
    const avoidX = this.avoidTileX;
    const avoidY = this.avoidTileY;

    for (let i = 0; i < 8; i++) {
      const nx = this.x + DIRS_8[i][0];
      const ny = this.y + DIRS_8[i][1];
      if (!stopAdjacent && nx === tx && ny === ty && this.canStepBetween(world, this.x, this.y, nx, ny)) {
        return { x: nx, y: ny };
      }
      if (stopAdjacent && (Math.abs(nx - tx) + Math.abs(ny - ty) === 1) &&
          this.canStepBetween(world, this.x, this.y, nx, ny)) {
        return { x: nx, y: ny };
      }
    }

    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;
    const fx = Sim._fx;
    const fy = Sim._fy;
    const st = Sim._st;

    const startIdx = this.y * W + this.x;
    const startManh = Math.abs(tx - this.x) + Math.abs(ty - this.y);
    const hWeight = startManh > 18 ? 1.2 : 0.85;
    sg[startIdx] = stamp;
    _closedStamp[startIdx] = stamp;
    _gCost[startIdx] = 0;

    let slotCount = 0;
    _heapSize = 0;
    const maxSlots = Math.min(_heapCap - 8, qx.length);

    for (let i = 0; i < 8; i++) {
      const dx = DIRS_8[i][0];
      const dy = DIRS_8[i][1];
      const nx = this.x + dx;
      const ny = this.y + dy;
      if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      if (avoidRivalYards && !startExiting && this.isRivalTurfYardTile(world, nx, ny)) continue;
      const nIdx = ny * W + nx;
      const nt = world.grid[ny][nx];
      if (lg && lg[nIdx] === 0 && !nt.isIndoors) continue;
      if (slotCount >= maxSlots) break;

      const tp = nt.type;
      const rKind = rg ? rg[nIdx] : 0;
      let mult = 1.0;
      if (rKind === 2 || tp === T.COBBLE_ROAD || tp === T.PACKED_ROAD || tp === T.STONE_BRIDGE) mult = 0.65;
      else if (rKind === 1 || tp === T.WOOD_BRIDGE || nt.isRoadDirt) mult = 0.85;
      else if (snowG && snowG[nIdx] > 0.70 && !isFleet) mult = 1.32;
      if (rawLg && rawLg[nIdx] > 0) mult *= 2.65;
      if (cfPrivG && rKind === 0 && cfPrivG[nIdx] !== 0) mult *= 6.5;
      let g = (dx !== 0 && dy !== 0) ? (mult * 1.18) : mult;
      if (tp === T.MEMORIAL && !(nx === tx && ny === ty)) g += 1.2;
      if (hasAvoid && nx === avoidX && ny === avoidY && !(nx === tx && ny === ty)) g += 18.0;

      const adx = nx >= tx ? (nx - tx) : (tx - nx);
      const ady = ny >= ty ? (ny - ty) : (ty - ny);
      const h = (adx >= ady ? (adx + ady * 0.22) : (ady + adx * 0.22)) * hWeight;
      const slot = slotCount++;
      sg[nIdx] = stamp;
      _gCost[nIdx] = g;
      qx[slot] = nx;
      qy[slot] = ny;
      fx[slot] = nx;
      fy[slot] = ny;
      st[slot] = 1;
      heapPush(slot, g + h);
    }

    let expanded = 0;
    const cap = Math.min(nodeCap, 4500);
    while (_heapSize > 0 && expanded < cap) {
      const slot = heapPop();
      const cx = qx[slot];
      const cy = qy[slot];
      const cIdx = cy * W + cx;
      if (_closedStamp[cIdx] === stamp) continue;
      _closedStamp[cIdx] = stamp;
      expanded++;

      const firstX = fx[slot];
      const firstY = fy[slot];
      if (!stopAdjacent && cx === tx && cy === ty) {
        return { x: firstX, y: firstY };
      }
      if (stopAdjacent && (Math.abs(cx - tx) + Math.abs(cy - ty) === 1)) {
        return { x: firstX, y: firstY };
      }

      const steps = st[slot];
      if (steps >= maxRadius) continue;
      const baseG = _gCost[cIdx];

      for (let i = 0; i < 8; i++) {
        const dx = DIRS_8[i][0];
        const dy = DIRS_8[i][1];
        const nx = cx + dx;
        const ny = cy + dy;
        if (!world.inBounds(nx, ny)) continue;
        if (maxRadius < 112 && (Math.abs(nx - this.x) > maxRadius || Math.abs(ny - this.y) > maxRadius)) continue;
        const idx = ny * W + nx;
        if (_closedStamp[idx] === stamp) continue;
        if (!this.canStepBetween(world, cx, cy, nx, ny)) continue;

        const nt = world.grid[ny][nx];
        const isGoal = stopAdjacent
          ? (Math.abs(nx - tx) + Math.abs(ny - ty) === 1)
          : (nx === tx && ny === ty);
        if (!isGoal) {
          if (avoidRivalYards && this.isRivalTurfYardTile(world, nx, ny)) continue;
          if (lg && lg[idx] === 0 && !nt.isIndoors) continue;
        }

        const tp = nt.type;
        const rKind = rg ? rg[idx] : 0;
        let mult = 1.0;
        if (rKind === 2 || tp === T.COBBLE_ROAD || tp === T.PACKED_ROAD || tp === T.STONE_BRIDGE) mult = 0.65;
        else if (rKind === 1 || tp === T.WOOD_BRIDGE || nt.isRoadDirt) mult = 0.85;
        else if (snowG && snowG[idx] > 0.70 && !isFleet) mult = 1.32;
        if (rawLg && rawLg[idx] > 0) mult *= 2.65;
        if (cfPrivG && !isGoal && rKind === 0 && cfPrivG[idx] !== 0) mult *= 6.5;
        let stepCost = (dx !== 0 && dy !== 0) ? (mult * 1.18) : mult;
        if (tp === T.MEMORIAL && !isGoal) stepCost += 1.2;
        if (hasAvoid && !isGoal && nx === avoidX && ny === avoidY) stepCost += 18.0;
        const nextG = baseG + stepCost;

        if (sg[idx] === stamp && nextG >= _gCost[idx] - 0.001) continue;
        if (slotCount >= maxSlots) continue;

        const nSlot = slotCount++;
        sg[idx] = stamp;
        _gCost[idx] = nextG;
        qx[nSlot] = nx;
        qy[nSlot] = ny;
        fx[nSlot] = firstX;
        fy[nSlot] = firstY;
        st[nSlot] = steps + 1;
        let h = 0;
        if (!isGoal) {
          const adx = nx >= tx ? (nx - tx) : (tx - nx);
          const ady = ny >= ty ? (ny - ty) : (ty - ny);
          h = (adx >= ady ? (adx + ady * 0.22) : (ady + adx * 0.22)) * hWeight;
        }
        heapPush(nSlot, nextG + h);
      }
    }
    if (world.setLastPathFail) {
      const reason = (_heapSize > 0 || slotCount >= maxSlots) ? 'budget_exceeded' : 'exhausted';
      world.setLastPathFail(this, tx, ty, adjacentOnly, reason, expanded, cap);
    }
    return null;
  },

  findNextStepBFS(world, tx, ty, maxRadius = 36, adjacentOnly = false) {
    if (!world || tx === null || ty === null || tx === undefined || ty === undefined || !(tx >= 0) || !(ty >= 0) || !world.inBounds(tx, ty)) {
      return null;
    }
    if (this.x === tx && this.y === ty) return null;
    if (adjacentOnly && Math.abs(this.x - tx) + Math.abs(this.y - ty) === 1) return null;
    if (this.isPathTargetUnreachable(world, tx, ty, adjacentOnly)) return null;

    const targetTile = world.grid[ty][tx];
    const targetPassable = this.isPassableForPath(targetTile);
    const stopAdjacent = adjacentOnly || !targetPassable;
    if (!stopAdjacent && world.isTileUnlocked && !world.isTileUnlocked(tx, ty)) {
      if (world.setLastPathFail) world.setLastPathFail(this, tx, ty, adjacentOnly, 'frontier_locked', 0, 0);
      this.recordUnreachablePathTarget(world, tx, ty, adjacentOnly, 90);
      return null;
    }
    if (!stopAdjacent && !targetPassable && (Math.abs(this.x - tx) + Math.abs(this.y - ty) === 1)) {
      return null;
    }

    const canAvoidYards = this._hasFeudEstates && !this.isCondemned && this.combatTargetId <= 0 && !this.fleeTarget &&
                          !this.isRivalTurfYardTile(world, tx, ty) && !this.isRivalTurfYardTile(world, this.x, this.y);

    // v1.1.7: Paranoid & Coward villagers slightly prefer walking along illuminated lantern/torch corridors after dark!
    if ((this.hasTrait('paranoid') || this.hasTrait('coward')) &&
        this.combatTargetId <= 0 && !this.fleeTarget && maxRadius <= 22 &&
        world.isNightDark && world.isNightDark() && world.lightGrid &&
        (world.lightGrid[this.y * world.w + this.x] > 0 || world.lightGrid[ty * world.w + tx] > 0)) {
      const litStep = this._findNextStepBFSPass(world, tx, ty, Math.min(18, maxRadius), canAvoidYards, 420, true, adjacentOnly);
      if (litStep) return litStep;
    }

    // Soft detour around feuding rivals' 2-tile Homestead Yards when walking elsewhere (falling back cleanly if blocked!)
    if (canAvoidYards) {
      const detour = this._findNextStepBFSPass(world, tx, ty, maxRadius, true, 700, false, adjacentOnly);
      if (detour) return detour;
    }

    const startManh = Math.abs(tx - this.x) + Math.abs(ty - this.y);
    const finalCap = Math.min(4500, Math.max(2400, startManh * 110, maxRadius > 56 ? 4200 : (maxRadius > 36 ? 3600 : 2400)));
    const step = this._findNextStepBFSPass(world, tx, ty, maxRadius, false, finalCap, false, adjacentOnly);
    if (!step) {
      this.recordUnreachablePathTarget(world, tx, ty, adjacentOnly, 90);
    }
    return step;
  },

  findNearestReachableTile(world, tileType, maxRadius, extraPredicate = null) {
    if (!tileType) return null;

    const T = Sim.CONFIG.TILES;
    const allowHighTemp = (tileType === T.CAMPFIRE || tileType === T.HEARTH);
    const avoidTown = this.isExiled && !this.canExileApproachTown(world, this._npcs);
    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;
    const st = Sim._st;

    let head = 0;
    let tail = 0;
    sg[this.y * world.w + this.x] = stamp;
    qx[tail] = this.x;
    qy[tail] = this.y;
    st[tail] = 0;
    tail++;

    const visitCap = maxRadius > 48 ? Math.min(3600, qx.length) : (maxRadius > 32 ? Math.min(2800, qx.length) : 1400);
    while (head < tail && head < visitCap) {
      const cx = qx[head];
      const cy = qy[head];
      const steps = st[head];
      head++;

      const curTile = world.grid[cy][cx];
      if (!curTile.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(cx, cy)) &&
          curTile.type === tileType && !curTile.onFire &&
          (allowHighTemp || curTile.temp < 130) &&
          !this.isTargetBlacklisted(world, cx, cy) &&
          (!avoidTown || world.minDistToClanTown(cx, cy) >= 16) &&
          (!extraPredicate || extraPredicate(curTile))) {
        return { x: cx, y: cy };
      }
      if (steps >= maxRadius) continue;

      for (let i = 0; i < 4; i++) {
        const nx = cx + DIRS_4[i][0];
        const ny = cy + DIRS_4[i][1];
        if (!world.inBounds(nx, ny)) continue;
        const idx = ny * world.w + nx;
        if (sg[idx] === stamp) continue;

        const t = world.grid[ny][nx];
        if (!t.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(nx, ny)) &&
            t.type === tileType && !t.onFire &&
            (allowHighTemp || t.temp < 130) &&
            !this.isTargetBlacklisted(world, nx, ny) &&
            (!avoidTown || world.minDistToClanTown(nx, ny) >= 16) &&
            (!extraPredicate || extraPredicate(t))) {
          return { x: nx, y: ny };
        }
        if (this.isPassableForPath(t)) {
          sg[idx] = stamp;
          qx[tail] = nx;
          qy[tail] = ny;
          st[tail] = steps + 1;
          tail++;
        }
      }
    }
    return null;
  },

  fleeHazard(world, log) {
    const T = Sim.CONFIG.TILES;
    let coolest = null;
    let minTemp = world.grid[this.y][this.x].temp;

    for (let i = 0; i < 8; i++) {
      const nx = this.x + DIRS_8[i][0];
      const ny = this.y + DIRS_8[i][1];
      if (!world.inBounds(nx, ny)) continue;
      // Never cut diagonally across wall corners or doors even when fleeing hazard!
      if (i >= 4 && !this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      const t = world.grid[ny][nx];
      if (!t || t.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(nx, ny))) continue;
      if (t.type !== T.CAMPFIRE && world.isTileWalkable(t) && this.isPassableForPath(t) && !t.onFire && t.temp < minTemp) {
        minTemp = t.temp;
        coolest = { x: nx, y: ny };
      }
    }
    if (coolest) {
      this.commitFootstep(world, coolest.x, coolest.y, 0);
    } else {
      this.checkAndEscapeTrap(world, log);
    }
  },

  // v3.4.2: Resolve a strictly walkable, unlocked, non-burning, non-campfire destination away from hazard/threat
  findSafeFleeDestination(world, threatX, threatY, stepDist = 7) {
    if (!world) return null;
    const T = Sim.CONFIG.TILES;
    const awayX = Math.max(2, Math.min(world.w - 3, this.x + (Math.sign(this.x - threatX) || 1) * stepDist));
    const awayY = Math.max(2, Math.min(world.h - 3, this.y + (Math.sign(this.y - threatY) || 1) * stepDist));
    for (let r = 0; r <= 3; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const cx = awayX + dx;
          const cy = awayY + dy;
          if (!world.inBounds(cx, cy)) continue;
          const t = world.grid[cy][cx];
          if (!t || t.type === T.CAMPFIRE || t.onFire || t.temp >= 85) continue;
          if (t.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(cx, cy))) continue;
          if (world.isTileWalkable(t) && this.isPassableForPath(t)) {
            return { x: cx, y: cy };
          }
        }
      }
    }
    return null;
  },

  stepToSafeNeighbor(world) {
    for (let i = 0; i < 8; i++) {
      const nx = this.x + DIRS_8[i][0];
      const ny = this.y + DIRS_8[i][1];
      if (this.canStepBetween(world, this.x, this.y, nx, ny)) {
        this.commitFootstep(world, nx, ny, 0);
        return true;
      }
    }
    return false;
  },

  // Safety net: if pathfinding hit 'exhausted' with <= 20 nodes inside an active construction footprint,
  // allow the villager to step out through the planned doorway instead of getting sealed inside.
  tryStepOutThroughPlannedDoorway(world) {
    if (!world || !world._lastPathFail) return false;
    const lpf = world._lastPathFail;
    if (lpf.npcId !== (this.id | 0) || lpf.failReason !== 'exhausted' || (lpf.nodesExpanded | 0) > 20) {
      return false;
    }
    const tx0 = this.x;
    const ty0 = this.y;

    const tryProject = (p) => {
      if (!p || p.w <= 0 || p.h <= 0) return false;
      if (tx0 < p.x0 || tx0 >= p.x0 + p.w || ty0 < p.y0 || ty0 >= p.y0 + p.h) return false;
      const dxp = p.doorX;
      const dyp = p.doorY;
      if (dxp === undefined || dyp === undefined || dxp < 0 || dyp < 0 || !world.inBounds(dxp, dyp)) return false;

      const dDoor = Math.abs(tx0 - dxp) + Math.abs(ty0 - dyp);
      if (dDoor <= 1) {
        const dt = world.grid[dyp][dxp];
        if (dt && !(dxp === tx0 && dyp === ty0) && !dt.frontierLocked &&
            (!world.isTileUnlocked || world.isTileUnlocked(dxp, dyp)) &&
            this.isPassableForPath(dt)) {
          this.commitFootstep(world, dxp, dyp, 1);
          return true;
        }
        // Planned doorway tile is temporarily solid (e.g., annex shared wall) — step across it onto a walkable exit tile
        const outX = dxp === p.x0 ? (dxp - 1) : (dxp === p.x0 + p.w - 1 ? (dxp + 1) : dxp);
        const outY = dyp === p.y0 ? (dyp - 1) : (dyp === p.y0 + p.h - 1 ? (dyp + 1) : dyp);
        if ((outX !== dxp || outY !== dyp) && world.inBounds(outX, outY)) {
          const ot = world.grid[outY][outX];
          if (ot && !ot.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(outX, outY)) && this.isPassableForPath(ot)) {
            this.commitFootstep(world, outX, outY, 1);
            return true;
          }
        }
        for (let i = 0; i < 4; i++) {
          const nx = dxp + DIRS_4[i][0];
          const ny = dyp + DIRS_4[i][1];
          if (nx === tx0 && ny === ty0) continue;
          if (!world.inBounds(nx, ny)) continue;
          const nt = world.grid[ny][nx];
          if (nt && !nt.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(nx, ny)) && this.isPassableForPath(nt)) {
            if (nx < p.x0 || nx >= p.x0 + p.w || ny < p.y0 || ny >= p.y0 + p.h || !nt.isIndoors) {
              this.commitFootstep(world, nx, ny, 1);
              return true;
            }
          }
        }
        return false;
      }

      let bestNx = -1;
      let bestNy = -1;
      let bestD = dDoor;
      for (let i = 0; i < 4; i++) {
        const nx = tx0 + DIRS_4[i][0];
        const ny = ty0 + DIRS_4[i][1];
        if (!world.inBounds(nx, ny)) continue;
        const nd = Math.abs(nx - dxp) + Math.abs(ny - dyp);
        if (nd < bestD && this.canStepBetween(world, tx0, ty0, nx, ny)) {
          bestD = nd;
          bestNx = nx;
          bestNy = ny;
        }
      }
      if (bestNx >= 0) {
        this.commitFootstep(world, bestNx, bestNy, 1);
        return true;
      }
      return false;
    };

    if (this.homeProject && tryProject(this.homeProject)) return true;
    const jobs = world.constructionJobs;
    if (jobs) {
      for (let i = 0; i < jobs.length; i++) {
        if (tryProject(jobs[i])) return true;
      }
    }
    if (world.gaolProject && tryProject(world.gaolProject)) return true;
    if (world.tavernProject && tryProject(world.tavernProject)) return true;
    if (world.mootHallProject && tryProject(world.mootHallProject)) return true;
    if (world.guildhallProject && tryProject(world.guildhallProject)) return true;
    if (world.boardingHallProject && tryProject(world.boardingHallProject)) return true;
    const ws = world.industrialWorkshops;
    if (ws) {
      for (let i = 0; i < ws.length; i++) {
        if (ws[i] && !ws[i].completed && tryProject(ws[i])) return true;
      }
    }
    return false;
  },

  moveAdjacentTo(world, tx, ty) {
    if (!world || tx === null || ty === null || tx === undefined || ty === undefined || !(tx >= 0) || !(ty >= 0) || !world.inBounds(tx, ty)) {
      this._targetX = -1;
      this._targetY = -1;
      return false;
    }
    this._targetX = tx;
    this._targetY = ty;
    this._lastStepMode = 'adjacent';
    if (Math.abs(this.x - tx) + Math.abs(this.y - ty) === 1) return true;
    if (this.isPathTargetUnreachable(world, tx, ty, true)) {
      if (world.setLastPathFail && this._lastFailToX === (tx | 0) && this._lastFailToY === (ty | 0) && this._lastFailReason) {
        world.setLastPathFail(this, tx, ty, true, this._lastFailReason, this._lastFailNodes | 0, this._lastFailCap | 0, this._lastFailGoal || '');
      }
      this._targetX = -1;
      this._targetY = -1;
      return false;
    }
    const crossesRiver = Boolean(world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, tx, ty));
    if (crossesRiver && world.hasAnyRiverBridge && !world.hasAnyRiverBridge()) {
      if (world.setLastPathFail) {
        const gt = world.describePathGoalTile ? `${world.describePathGoalTile(tx, ty, this)} [no_river_bridge]` : '[no_river_bridge]';
        world.setLastPathFail(this, tx, ty, true, 'exhausted', 0, 0, gt);
      }
      this.recordUnreachablePathTarget(world, tx, ty, true, 90);
      this._targetX = -1;
      this._targetY = -1;
      return false;
    }

    // O(1) check that at least one cardinal neighbor of (tx, ty) is unlocked & passable
    let hasAdjGoal = false;
    let hasUnlockedAdj = false;
    for (let i = 0; i < 4; i++) {
      const nx = tx + DIRS_4[i][0];
      const ny = ty + DIRS_4[i][1];
      if (!world.inBounds(nx, ny)) continue;
      if (world.isTileUnlocked && !world.isTileUnlocked(nx, ny)) continue;
      hasUnlockedAdj = true;
      if (this.isPassableForPath(world.grid[ny][nx])) {
        hasAdjGoal = true;
        break;
      }
    }
    if (!hasAdjGoal) {
      if (world.setLastPathFail) world.setLastPathFail(this, tx, ty, true, hasUnlockedAdj ? 'goal_solid' : 'frontier_locked', 0, 0);
      this.recordUnreachablePathTarget(world, tx, ty, true, 90);
      this._targetX = -1;
      this._targetY = -1;
      return false;
    }

    // Single multi-goal BFS pass resolves ALL valid cardinal neighbors at once!
    const rawDist = Math.abs(tx - this.x) + Math.abs(ty - this.y);
    const searchRad = crossesRiver
      ? Math.max(120, rawDist + 40)
      : Math.min(96, Math.max(36, rawDist + 24));
    const step = this.findNextStepBFS(world, tx, ty, searchRad, true);
    if (step && (step.x !== this.x || step.y !== this.y)) {
      this.commitFootstep(world, step.x, step.y, 2);
      return true;
    }
    if (this.tryStepOutThroughPlannedDoorway(world)) return true;
    this.recordUnreachablePathTarget(world, tx, ty, true, 90);
    this._targetX = -1;
    this._targetY = -1;
    return false;
  },

  moveToward(world, tx, ty, keepRawTarget = false) {
    if (!world || tx === null || ty === null || tx === undefined || ty === undefined || !(tx >= 0) || !(ty >= 0) || !world.inBounds(tx, ty)) {
      if (!keepRawTarget) {
        this._targetX = -1;
        this._targetY = -1;
      }
      return false;
    }
    if (!keepRawTarget) {
      this._targetX = tx;
      this._targetY = ty;
      this._lastStepMode = 'toward';
    }
    if (this.x === tx && this.y === ty) return true;
    if (this.isPathTargetUnreachable(world, tx, ty, false)) {
      if (world.setLastPathFail && this._lastFailToX === (tx | 0) && this._lastFailToY === (ty | 0) && this._lastFailReason) {
        world.setLastPathFail(this, tx, ty, false, this._lastFailReason, this._lastFailNodes | 0, this._lastFailCap | 0, this._lastFailGoal || '');
      }
      if (!keepRawTarget) {
        this._targetX = -1;
        this._targetY = -1;
      }
      return false;
    }

    const targetTile = world.grid[ty][tx];
    const targetPassable = this.isPassableForPath(targetTile);
    if (targetPassable && world.isTileUnlocked && !world.isTileUnlocked(tx, ty)) {
      if (world.setLastPathFail) world.setLastPathFail(this, tx, ty, false, 'frontier_locked', 0, 0);
      this.recordUnreachablePathTarget(world, tx, ty, false, 90);
      if (!keepRawTarget) {
        this._targetX = -1;
        this._targetY = -1;
      }
      return false;
    }
    const curStart = world.grid[this.y] && world.grid[this.y][this.x];
    const crossesRiver = Boolean(world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, tx, ty));
    if (crossesRiver && world.hasAnyRiverBridge && !world.hasAnyRiverBridge()) {
      if (world.setLastPathFail) {
        const gt = world.describePathGoalTile ? `${world.describePathGoalTile(tx, ty, this)} [no_river_bridge]` : '[no_river_bridge]';
        world.setLastPathFail(this, tx, ty, false, 'exhausted', 0, 0, gt);
      }
      this.recordUnreachablePathTarget(world, tx, ty, false, 90);
      if (!keepRawTarget) {
        this._targetX = -1;
        this._targetY = -1;
      }
      return false;
    }

    const rawDist = Math.abs(tx - this.x) + Math.abs(ty - this.y);
    const searchRad = crossesRiver
      ? Math.max(120, rawDist + 40)
      : Math.min(96, Math.max(36, rawDist + 24));
    const step = this.findNextStepBFS(world, tx, ty, searchRad, false);
    if (step && (step.x !== this.x || step.y !== this.y)) {
      this.commitFootstep(world, step.x, step.y, 2);
      return true;
    }

    // Only allow direct open-field step fallback for very long paths with clear open-ground lookahead (never walk into concave cliff/lake pockets!)
    const crossesIndoorWall = Boolean(targetTile && targetTile.isIndoors) !== Boolean(curStart && curStart.isIndoors);
    if (!crossesRiver && !crossesIndoorWall && targetPassable && rawDist > 64) {
      const T = Sim.CONFIG.TILES;
      const dx = Math.sign(tx - this.x);
      const dy = Math.sign(ty - this.y);
      for (let i = 0; i < 3; i++) {
        const gdx = i === 2 ? 0 : dx;
        const gdy = i === 1 ? 0 : dy;
        const cx = this.x + gdx;
        const cy = this.y + gdy;
        if (cx === this.x && cy === this.y) continue;
        if (!this.canStepBetween(world, this.x, this.y, cx, cy)) continue;
        const lx = cx + gdx;
        const ly = cy + gdy;
        if (world.inBounds(lx, ly)) {
          const lt = world.grid[ly][lx];
          if (!lt || lt.type === T.CLIFF || lt.type === T.WATER || !this.canStepBetween(world, cx, cy, lx, ly)) {
            continue;
          }
        }
        this.commitFootstep(world, cx, cy, 2);
        return true;
      }
    }
    if (this.tryStepOutThroughPlannedDoorway(world)) return true;
    this.recordUnreachablePathTarget(world, tx, ty, false, 90);
    if (!keepRawTarget) {
      this._targetX = -1;
      this._targetY = -1;
    }
    return false;
  },

  // v1.1.1: Find a concrete, BFS-reachable walkable EXTERIOR tile (!isIndoors && !== WOOD_DOOR, 1-2 tiles outside exterior doorway)
  findReachableExteriorExitTile(world) {
    const T = Sim.CONFIG.TILES;
    const cur = world.grid[this.y] && world.grid[this.y][this.x];
    if (!cur) return null;

    // 1. Prefer 2 tiles (then 1 tile) directly outside the estate's exterior WOOD_DOOR so NPC clears the doorway!
    const refRoomId = cur.roomId > 0 ? cur.roomId : (cur.doorRoomId || 0);
    if (refRoomId > 0) {
      const room = world.getRoomById(refRoomId);
      const exX = room ? (room.exitDoorX !== undefined ? room.exitDoorX : room.doorX) : -1;
      const exY = room ? (room.exitDoorY !== undefined ? room.exitDoorY : room.doorY) : -1;
      if (room && world.inBounds(exX, exY)) {
        for (let dist = 2; dist >= 1; dist--) {
          for (let i = 0; i < 4; i++) {
            const ox = exX + DIRS_4[i][0] * dist;
            const oy = exY + DIRS_4[i][1] * dist;
            if (!world.inBounds(ox, oy)) continue;
            if (dist === 2) {
              const mx = exX + DIRS_4[i][0];
              const my = exY + DIRS_4[i][1];
              const mt = world.grid[my][mx];
              if (mt.isIndoors || mt.type.isDoor || !this.isPassableForPath(mt)) continue;
            }
            const ot = world.grid[oy][ox];
            if (!ot.isIndoors && !ot.type.isDoor && !this.isTargetBlacklisted(world, ox, oy) &&
                this.canReachTileBFS(world, ox, oy, 26)) {
              return { x: ox, y: oy };
            }
          }
        }
      }
    }

    // 2. Zero-allocation BFS scan for nearest reachable true outdoor non-door tile within 22 steps
    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;
    const st = Sim._st;

    let head = 0;
    let tail = 0;
    sg[this.y * world.w + this.x] = stamp;
    qx[tail] = this.x;
    qy[tail] = this.y;
    st[tail] = 0;
    tail++;

    while (head < tail && head < 520) {
      const cx = qx[head];
      const cy = qy[head];
      const steps = st[head];
      head++;

      if (steps >= 1) {
        const ct = world.grid[cy][cx];
        if (!ct.isIndoors && !ct.type.isDoor && !this.isTargetBlacklisted(world, cx, cy)) {
          return { x: cx, y: cy };
        }
      }
      if (steps >= 22) continue;

      for (let i = 0; i < 8; i++) {
        const nx = cx + DIRS_8[i][0];
        const ny = cy + DIRS_8[i][1];
        if (!world.inBounds(nx, ny)) continue;
        const idx = ny * world.w + nx;
        if (sg[idx] === stamp) continue;
        if (this.canStepBetween(world, cx, cy, nx, ny)) {
          sg[idx] = stamp;
          qx[tail] = nx;
          qy[tail] = ny;
          st[tail] = steps + 1;
          tail++;
        }
      }
    }
    return null;
  },

  stepExitIndoorsFirst(world, actionLabel = 'Stepping outside') {
    const cur = world.grid[this.y] && world.grid[this.y][this.x];
    if (!cur || (!cur.isIndoors && !cur.type.isDoor)) {
      this.exitTarget = null;
      return false;
    }

    // v1.1.6: 40-tick Indoor Dwell Hysteresis — never hold back escaping Exiles or fleeing NPCs!
    if (cur.isIndoors && !this.isExiled && !this.fleeingToOutlands && !this.isCondemned &&
        this.combatTargetId <= 0 && !this.fleeTarget &&
        this.hunger >= 32 && this.warmth >= 28 &&
        world.tickCount < (this._indoorDwellUntil || 0)) {
      this.action = 'Resting indoors';
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }

    // Reuse an existing valid exterior exit target if still reachable
    if (this.exitTarget && world.tickCount < this.exitTarget.expireTick &&
        world.inBounds(this.exitTarget.x, this.exitTarget.y)) {
      const et = world.grid[this.exitTarget.y][this.exitTarget.x];
      if (!et.isIndoors && !et.type.isDoor && this.moveToward(world, this.exitTarget.x, this.exitTarget.y)) {
        if (this.exitTarget) this.exitTarget.label = actionLabel;
        this.action = actionLabel;
        this._shelteringIndoors = false;
        this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 40);
        return true;
      }
      this.exitTarget = null;
    }

    const ext = this.findReachableExteriorExitTile(world);
    if (ext && this.moveToward(world, ext.x, ext.y)) {
      this.exitTarget = {
        x: ext.x,
        y: ext.y,
        label: actionLabel,
        expireTick: world.tickCount + 28
      };
      this.action = actionLabel;
      this._shelteringIndoors = false;
      this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 40);
      return true;
    }

    // Walled-in room with no reachable exterior door -> escape trap rather than looping with (-1,-1)!
    if (world.ejectNpcToClearExterior && world.ejectNpcToClearExterior(this, this.isExiled || this.fleeingToOutlands)) {
      this.action = actionLabel;
      return true;
    }
    this.checkAndEscapeTrap(world, null);
    return false;
  },

  wander(world, npcs, log) {
    if (this.stepExitIndoorsFirst(world, 'Stepping outside')) {
      return;
    }
    this.action = 'Exploring';
    if (npcs.length > 1 && Math.random() < 0.35) {
      const other = npcs[Math.floor(Math.random() * npcs.length)];
      if (other !== this && other.alive && this.dna.sociability > 0.6 && this.getTrust(other.id) >= -0.15 &&
          (!world.isTileUnlocked || world.isTileUnlocked(other.x, other.y))) {
        const otherT = world.inBounds(other.x, other.y) ? world.grid[other.y][other.x] : null;
        if (otherT && !otherT.frontierLocked) {
          const step = this.findNextStepBFS(world, other.x, other.y, 18);
          if (step && (step.x !== this.x || step.y !== this.y)) {
            this.commitFootstep(world, step.x, step.y, 2);
            this.action = `Hanging near ${other.name}`;
            return;
          }
        }
      }
    } else if (this.dna.sociability < 0.25 && Math.random() < 0.08) {
      this.say('Better off on my own...');
    }

    const T = Sim.CONFIG.TILES;
    const start = Math.floor(Math.random() * 4);
    const seeksNightLight = (this.hasTrait('paranoid') || this.hasTrait('coward')) &&
                            world.isNightDark && world.isNightDark() && Boolean(world.lightGrid);
    const totalPasses = seeksNightLight ? 3 : 2;
    for (let pass = 0; pass < totalPasses; pass++) {
      for (let k = 0; k < 4; k++) {
        const pick = DIRS_4[(start + k) & 3];
        const nx = this.x + pick[0];
        const ny = this.y + pick[1];
        if (this.canStepBetween(world, this.x, this.y, nx, ny)) {
          const t = world.grid[ny][nx];
          if (t.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(nx, ny))) continue;
          if (!t.isIndoors && !Sim.isAnyDoorTile(t.type)) {
            if (seeksNightLight && pass === 0 &&
                (this.isRivalTurfYardTile(world, nx, ny) || world.lightGrid[ny * world.w + nx] === 0)) {
              continue;
            }
            if ((seeksNightLight ? pass === 1 : pass === 0) && (this.isRivalTurfYardTile(world, nx, ny) || (this.isCommonfolk && this.isPrivatePropertyForCommonfolk(world, nx, ny)))) continue;
            this.commitFootstep(world, nx, ny, 3);
            return;
          }
        }
      }
    }
    for (let k = 0; k < 4; k++) {
      const pick = DIRS_4[(start + k) & 3];
      const nx = this.x + pick[0];
      const ny = this.y + pick[1];
      if (this.canStepBetween(world, this.x, this.y, nx, ny) && !Sim.isAnyDoorTile(world.grid[ny][nx].type) &&
          !world.grid[ny][nx].frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(nx, ny))) {
        this.commitFootstep(world, nx, ny, 3);
        return;
      }
    }
    this._didStationaryWork = true;
    this.moveCooldown = 3;
  },

  // --- PREMEDITATED MURDER, PHYSICAL FORENSICS, INVESTIGATORS & SALEM RUMORS ---

  findNearestWaterBank(world, maxRadius = 20) {
    const T = Sim.CONFIG.TILES;
    const stamp = Sim._nextStamp();
    const sg = Sim._stampGrid;
    const qx = Sim._qx;
    const qy = Sim._qy;
    const st = Sim._st;

    let head = 0;
    let tail = 0;
    sg[this.y * world.w + this.x] = stamp;
    qx[tail] = this.x;
    qy[tail] = this.y;
    st[tail] = 0;
    tail++;

    const visitCap = maxRadius > 48 ? Math.min(3600, qx.length) : (maxRadius > 32 ? Math.min(2800, qx.length) : 1400);
    while (head < tail && head < visitCap) {
      const cx = qx[head];
      const cy = qy[head];
      const steps = st[head];
      head++;

      for (let i = 0; i < 4; i++) {
        const wx = cx + DIRS_4[i][0];
        const wy = cy + DIRS_4[i][1];
        if (world.inBounds(wx, wy) && world.grid[wy][wx].type === T.WATER) {
          return { x: cx, y: cy };
        }
      }
      if (steps >= maxRadius) continue;

      for (let i = 0; i < 4; i++) {
        const nx = cx + DIRS_4[i][0];
        const ny = cy + DIRS_4[i][1];
        if (!world.inBounds(nx, ny)) continue;
        const idx = ny * world.w + nx;
        if (sg[idx] === stamp) continue;

        const t = world.grid[ny][nx];
        if (this.isPassableForPath(t)) {
          sg[idx] = stamp;
          qx[tail] = nx;
          qy[tail] = ny;
          st[tail] = steps + 1;
          tail++;
        }
      }
    }
    return null;
  },

  tryCowardFlee(world, npcs) {
    let threatX = -1;
    let threatY = -1;
    let threatMsg = '';

    for (let dy = -4; dy <= 4 && threatX < 0; dy++) {
      const ny = this.y + dy;
      if (ny < 0 || ny >= world.h) continue;
      for (let dx = -4; dx <= 4; dx++) {
        const nx = this.x + dx;
        if (nx >= 0 && nx < world.w && world.grid[ny][nx].onFire) {
          threatX = nx;
          threatY = ny;
          threatMsg = 'Fire!! Getting out of here!';
          break;
        }
      }
    }

    if (threatX < 0 && npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (o === this || !o.alive) continue;
        const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
        if (d <= 5 && (o.bloodiedTimer > 0 || (o.combatTargetId > 0 && d <= 4))) {
          threatX = o.x;
          threatY = o.y;
          threatMsg = o.bloodiedTimer > 0 ? `Blood on ${o.name}'s hands—stay back!!` : 'Fighting!! Running clear!';
          break;
        }
      }
    }

    if (threatX < 0) return false;
    if (this.journeyLock) {
      this.blacklistTarget(world, this.journeyLock.tx, this.journeyLock.ty, 150);
      this.journeyLock = null;
    }
    const safeDest = this.findSafeFleeDestination(world, threatX, threatY, 7);
    if (!safeDest || !this.moveToward(world, safeDest.x, safeDest.y)) return false;
    this.action = 'Fleeing in panic!';
    if (this.thoughtCooldown <= 0) this.say(threatMsg, 'danger', false, 'Coward fled from danger!');
    return true;
  },

  isInSameIndoorRoomAs(world, tx, ty) {
    if (!world || !world.inBounds(tx, ty) || !world.inBounds(this.x, this.y)) return false;
    const targetTile = world.grid[ty][tx];
    if (!targetTile || !targetTile.isIndoors) return true;
    const hRm = world.roomGrid ? world.roomGrid[ty * world.w + tx] : (targetTile.roomId || 0);
    const myRm = world.roomGrid ? world.roomGrid[this.y * world.w + this.x] : (world.grid[this.y][this.x].roomId || 0);
    return hRm > 0 && myRm === hRm;
  },

  findIndoorStandTileNear(world, tx, ty) {
    if (!world || !world.inBounds(tx, ty)) return null;
    const T = Sim.CONFIG.TILES;
    const targetTile = world.grid[ty][tx];
    const hRm = world.roomGrid ? world.roomGrid[ty * world.w + tx] : (targetTile ? targetTile.roomId : 0);
    if (!targetTile || !targetTile.isIndoors || hRm <= 0) return { x: tx, y: ty };
    if (world.findOpenIndoorFloorTile) {
      const dispersed = world.findOpenIndoorFloorTile(hRm, tx, ty, this._npcs, this.id);
      if (dispersed) return dispersed;
    }
    const dirs = Sim.NPCHelpers.DIRS_8;
    for (let i = 0; i < 8; i++) {
      const nx = tx + dirs[i][0];
      const ny = ty + dirs[i][1];
      if (!world.inBounds(nx, ny)) continue;
      const nt = world.grid[ny][nx];
      if (!nt || !nt.isIndoors || Sim.isAnyDoorTile(nt.type) || nt.type === T.LOFT_STAIRS || !this.isPassableForPath(nt)) continue;
      const nRm = world.roomGrid ? world.roomGrid[ny * world.w + nx] : (nt.roomId || 0);
      if (nRm === hRm) return { x: nx, y: ny };
    }
    if (targetTile.type !== T.LOFT_STAIRS && this.isPassableForPath(targetTile)) return { x: tx, y: ty };
    return null;
  }
  });
})();
