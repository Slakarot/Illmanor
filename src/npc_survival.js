// src/npc_survival.js — Needs, Foraging, Curing Racks, Firewood, Warmth & Indoor Shelter/Sleep
(() => {
  const { DIRS_4, DIRS_8 } = Sim.NPCHelpers;

  const SURV_BARKS_RAIN_GO = Object.freeze([
  'Great, soaked again.',
  'Nothing like walking home in sideways rain.',
  'Heading home before my boots turn into soup.'
]);
const SURV_BARKS_SNOW_GO = Object.freeze([
  'Blizzard out there—hard pass, heading inside.',
  'Nope. Snowstorm. I am going indoors.'
]);
const SURV_BARKS_WARM_IN = Object.freeze([
  'Warm & dry inside!',
  'Roof over my head, dry socks. Peak living.',
  'Sturdy roof, warm hearth. Zero complaints.'
]);
const SURV_BARKS_CRATE = Object.freeze([
  'Built a crate so my spine gets a day off.',
  'My back is gonna hate me tomorrow—but at least we have a crate.'
]);
Object.assign(Sim.NPC.prototype, {
  // Warm body heat + damp weather rots raw berries carried in pockets!
  stepPocketSpoilage(world, log) {
    if (this.isSpecialGuest && Sim.SpecialAbilities && Sim.SpecialAbilities.isSpoilImmune(this)) {
      this.pocketSpoilTimer = 0;
      return;
    }
    if (this.inventory.berries <= 0) {
      this.pocketSpoilTimer = 0;
      return;
    }
    const rainPenalty = world.weather === 'Rain' ? 1.6 : 1.0;
    const crowdPenalty = this.inventory.berries > 3 ? 1.5 : 1.0; // Crushed berries spoil faster
    this.pocketSpoilTimer += 0.0023 * rainPenalty * crowdPenalty;

    if (this.pocketSpoilTimer >= 1.0) {
      this.pocketSpoilTimer = 0;
      this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - 1);
      if (world && world.stats) world.stats.lifetimeRotted++;
      const prev = this.memory.spoilAwareness;
      this.memory.spoilAwareness = Math.min(1.0, this.memory.spoilAwareness + 0.30);
      if (prev < 0.35 && this.memory.spoilAwareness >= 0.35) {
        this.say('Ugh, berries rotted in my hands! Need to dry or cool them!', 'eureka', true);
        log(`${this.name}'s pocket berries spoiled—sparking the idea to dry or store food properly!`, 'build', { pos: [this.x, this.y], npcId: this.id });
      } else if (Math.random() < 0.10) {
        this.say('Gross... a berry went moldy.');
      }
    }
  },

  withdrawFoodFromStorage(world) {
    const isStarvingEmergency = this.hunger <= 28;
    if (!isStarvingEmergency && world && world.tickCount < (this._emptyGranaryBackoffUntil || 0)) {
      return false;
    }
    if (this.freeCarrySpace() <= 0) {
      if (this.hunger < 36 && (this.inventory.wood || 0) > 0) this.inventory.wood--;
      else if (this.hunger < 36 && (this.inventory.stone || 0) > 0) this.inventory.stone--;
      else if (isStarvingEmergency && (this.inventory.ore || 0) > 0) this.inventory.ore--;
      else if (isStarvingEmergency && (this.inventory.hardwood || 0) > 0) this.inventory.hardwood--;
      else if (isStarvingEmergency && (this.inventory.ashlar || 0) > 0) this.inventory.ashlar--;
      else if (isStarvingEmergency && (this.inventory.curedLeather || 0) > 0) this.inventory.curedLeather--;
      else if (isStarvingEmergency && (this.inventory.rawHide || 0) > 0) this.inventory.rawHide--;
      else if (isStarvingEmergency && (this.inventory.herbs || 0) > 0) this.inventory.herbs--;
      else if (isStarvingEmergency && (this.inventory.ingot || 0) > 0) this.inventory.ingot--;
      else if (isStarvingEmergency && (this.inventory.rawMeat || 0) > 0) this.inventory.rawMeat--;
      else if (isStarvingEmergency && (this.inventory.rawFish || 0) > 0) this.inventory.rawFish--;
      else if (isStarvingEmergency && (this.inventory.poultice || 0) > 0) this.inventory.poultice--;
      else if (isStarvingEmergency && (this.inventory.frostTonic || 0) > 0) this.inventory.frostTonic--;
      else if (isStarvingEmergency && (this.inventory.calmingDraught || 0) > 0) this.inventory.calmingDraught--;
      else if (isStarvingEmergency && (this.inventory.nightshade || 0) > 0) this.inventory.nightshade--;
      else return false;
    }

    const T = Sim.CONFIG.TILES;
    const npcs = this._npcs || world.npcs;
    const isCriticalHunger = this.hunger < 25;
    const cfAllowGrain = this.isCommonfolk && (this.canCommonfolkEatGrainNow ? this.canCommonfolkEatGrainNow(world) : isCriticalHunger);
    const cfAllowHighTier = this.isCommonfolk && (isCriticalHunger || (this.hunger <= 24 &&
      (!this.hasAccessibleBerryStaple || !this.hasAccessibleBerryStaple(world))));
    const wStats = (world && world.stats) ? world.stats : null;
    const dryAndHighTierTotal = wStats
      ? ((wStats.storedRations || 0) + (wStats.storedSmokedMeat || 0) + (wStats.storedSmokedFish || 0) + (wStats.storedGrain || 0))
      : 0;
    const winterNoDry = Boolean(world && world.season === 'Winter' && (!wStats || (wStats.storedRations || 0) <= 0));
    const grainPreferredOverEmptyRations = Boolean(wStats && (wStats.storedRations || 0) < 15 && (wStats.storedGrain || 0) >= 12);
    const mcAllowRawBerries = !this.isCommonfolk && (
      isCriticalHunger ||
      (this.hunger <= 58 && (winterNoDry || dryAndHighTierTotal <= 4)) ||
      (this.hunger <= 42 && (!this.hasAccessibleHighTierFood || !this.hasAccessibleHighTierFood(world)))
    );

    const hasEligibleFoodInStore = (tile, allowNonFriendlyGrainMeat, sx = -1, sy = -1) => {
      const st = tile && tile.storage;
      if (!st) return false;
      // Never route to unenclosed / orphaned estate larders or ruined estate chests (roomGrid === 0)!
      if (sx >= 0 && sy >= 0 && world.roomGrid) {
        const sIdx = sy * world.w + sx;
        const isOrphanedEstateStore = (st.isEstateLarder || (world.ruinEstateGrid && world.ruinEstateGrid[sIdx] > 0)) &&
          (!tile.isIndoors || world.roomGrid[sIdx] <= 0);
        if (isOrphanedEstateStore) return false;
      }
      if (!this.isCommonfolk && tile.isIndoors && tile.roomId > 0 && world.rooms &&
          world.rooms[tile.roomId - 1] && world.rooms[tile.roomId - 1].isBoardingHallRoom) {
        return false;
      }
      if (this.isCommonfolk) {
        if ((st.berries || 0) > 0 || (st.rations || 0) > 0 || (st.smokedFish || 0) > 0) return true;
        if (cfAllowGrain && (st.grain || 0) > 0) return true;
        return cfAllowHighTier && allowNonFriendlyGrainMeat && (((st.grain || 0) + (st.smokedMeat || 0)) > 0);
      }
      if (allowNonFriendlyGrainMeat && (((st.smokedMeat || 0) + (st.smokedFish || 0) + (st.grain || 0)) > 0)) return true;
      if ((st.rations || 0) > 0) return true;
      return mcAllowRawBerries && (st.berries || 0) > 0;
    };

    let isEmergencyRelief = false;
    let storePos = this.findNearestReachableStorage(world, isStarvingEmergency ? 48 : 24, (tile, sx, sy) => {
      if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
      return hasEligibleFoodInStore(tile, true, sx, sy);
    });

    // v1.0.2 + v1.2.1 + v1.3.0 + v1.7.2 + v2.9.6h: Non-exiled clan villagers may draw emergency food (or surplus communal grain when dryStored < 20!)
    const emergencyReliefCut = world && world.getEmergencyReliefCut
      ? world.getEmergencyReliefCut()
      : ((world && world.council && world.council.formed && world.council.regime === 'Merciful Order') ? 38 : 28);
    const grainSurplusRelief = Boolean(wStats && (wStats.storedRations || 0) < 20 && (wStats.storedGrain || 0) >= 12 && this.hunger < 50);
    if (!storePos && !this.isExiled && (this.hunger < emergencyReliefCut || grainSurplusRelief)) {
      storePos = this.findNearestReachableStorage(world, isStarvingEmergency ? 68 : 42, (tile, sx, sy) => {
        if (!hasEligibleFoodInStore(tile, isStarvingEmergency || grainSurplusRelief, sx, sy)) return false;
        if (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE && tile.type !== T.DRYING_RACK &&
            tile.type !== T.SMOKEHOUSE && tile.type !== T.STOREHOUSE && tile.type !== T.GRAIN_SILO) return false;
        const oid = tile.storage.ownerId;
        const ownerNpc = (oid > 0 && npcs) ? npcs[oid - 1] : null;
        if (ownerNpc && ownerNpc.alive && ownerNpc.isExiled) return false;
        if (ownerNpc && ownerNpc.alive && ownerNpc.geniusRole === 'Cultivator' && this.hunger >= 20 && !this.isFriendlyStorage(world, tile, sx, sy)) {
          if (!(grainSurplusRelief && (tile.storage.grain || 0) >= 12)) return false;
        }
        return true;
      });
      if (storePos) isEmergencyRelief = true;
    }
    if (!storePos) {
      // v1.1.8: 60-tick empty-granary backoff so starving villagers don't ping-pong every 9 ticks between empty granaries & desperation actions!
      this._emptyGranaryBackoffUntil = world.tickCount + 60;
      return false;
    }

    const d = Math.abs(storePos.x - this.x) + Math.abs(storePos.y - this.y);
    if (d <= 1) {
      const storeTile = world.grid[storePos.y][storePos.x];
      const st = storeTile.storage;
      const friendly = this.isFriendlyStorage(world, storeTile, storePos.x, storePos.y);
      const allowGrainMeat = (friendly || isStarvingEmergency) && (!this.isCommonfolk || cfAllowHighTier);
      const allowGrainDraw = (friendly || isStarvingEmergency || grainSurplusRelief) && (!this.isCommonfolk || cfAllowGrain || cfAllowHighTier);
      const allowBerries = this.isCommonfolk || mcAllowRawBerries;
      const totalAvail =
        (allowGrainMeat ? ((st.smokedMeat || 0) + (st.smokedFish || 0)) : 0) +
        (allowGrainDraw ? (st.grain || 0) : 0) +
        (allowBerries ? (st.berries || 0) : 0) +
        (st.rations || 0) +
        (this.isCommonfolk ? (st.smokedFish || 0) : 0);
      if (totalAvail <= 0) {
        this._emptyGranaryBackoffUntil = world.tickCount + 60;
        return false;
      }
      const gluttonHoarder = this.hasTrait('glutton') || this.hasTrait('hoarder');
      const wantBase = isEmergencyRelief ? 1 : ((gluttonHoarder && totalAvail >= 6) ? 3 : 2);
      const want = Math.min(wantBase, this.freeCarrySpace());
      let taken = 0;
      let primaryLabel = '';
      while (taken < want) {
        if (this.isCommonfolk) {
          if (grainPreferredOverEmptyRations && allowGrainDraw && (st.grain || 0) > 0) {
            st.grain--;
            this.inventory.grain = (this.inventory.grain || 0) + 1;
            if (!primaryLabel) primaryLabel = 'Took grain from communal stores';
            taken++;
          } else if ((st.berries || 0) > 0) {
            st.berries--;
            this.inventory.berries++;
            if (!primaryLabel) primaryLabel = isEmergencyRelief ? 'Took emergency berries from clan stores' : 'Took berries from stores';
            taken++;
          } else if ((st.rations || 0) > 0) {
            st.rations--;
            this.inventory.rations++;
            if (!primaryLabel) primaryLabel = isEmergencyRelief ? 'Took emergency ration from clan granary' : 'Took dried rations';
            taken++;
          } else if ((st.smokedFish || 0) > 0) {
            st.smokedFish--;
            this.inventory.smokedFish = (this.inventory.smokedFish || 0) + 1;
            if (!primaryLabel) primaryLabel = 'Took smoked fish from stores';
            taken++;
          } else if (allowGrainDraw && (st.grain || 0) > 0) {
            st.grain--;
            this.inventory.grain = (this.inventory.grain || 0) + 1;
            if (!primaryLabel) primaryLabel = 'Took grain from stores';
            taken++;
          } else if (allowGrainMeat && (st.smokedMeat || 0) > 0) {
            st.smokedMeat--;
            this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + 1;
            if (!primaryLabel) primaryLabel = 'Took emergency smoked meat from pantry';
            taken++;
          } else {
            break;
          }
        } else {
          if (allowGrainMeat && (st.smokedMeat || 0) > 0) {
            st.smokedMeat--;
            this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + 1;
            if (!primaryLabel) primaryLabel = 'Took smoked meat from pantry';
            taken++;
          } else if (allowGrainMeat && (st.smokedFish || 0) > 0) {
            st.smokedFish--;
            this.inventory.smokedFish = (this.inventory.smokedFish || 0) + 1;
            if (!primaryLabel) primaryLabel = 'Took smoked fish from pantry';
            taken++;
          } else if (allowGrainMeat && (st.grain || 0) > 0) {
            st.grain--;
            this.inventory.grain = (this.inventory.grain || 0) + 1;
            if (!primaryLabel) primaryLabel = 'Took cured grain from pantry';
            taken++;
          } else if ((st.rations || 0) > 0) {
            st.rations--;
            this.inventory.rations++;
            if (!primaryLabel) primaryLabel = isEmergencyRelief ? 'Took emergency ration from clan granary' : 'Took dried rations';
            taken++;
          } else if (allowBerries && (st.berries || 0) > 0) {
            st.berries--;
            this.inventory.berries++;
            if (!primaryLabel) primaryLabel = 'Took emergency berries from stores';
            taken++;
          } else {
            break;
          }
        }
      }
      if (taken <= 0) {
        this._emptyGranaryBackoffUntil = world.tickCount + 60;
        return false;
      }
      this.action = taken > 1 ? `${primaryLabel} (x${taken})` : primaryLabel;
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }

    if (!this.moveAdjacentTo(world, storePos.x, storePos.y)) {
      this.blacklistTarget(world, storePos.x, storePos.y, 150);
      return false;
    }
    this.action = isEmergencyRelief ? 'Hurrying to clan granary for emergency ration' : 'Heading to food stores';
    return true;
  },

  campHasStorageRoom(world) {
    const pos = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
      if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
      return world.getStorageUsed(tile.storage) < tile.type.cap;
    }, 72);
    return pos !== null;
  },

  withdrawMaterialFromStorage(world, matKey, needed = 1, maxRad = 22) {
    const allowed = matKey === 'wood' || matKey === 'stone' || matKey === 'ore' || matKey === 'ingot' ||
                    matKey === 'hardwood' || matKey === 'ashlar' || matKey === 'curedLeather';
    if (!world || !allowed) return false;
    if (matKey === 'wood' && this._actLockDomain === 'quarry_trek' && world.tickCount < (this._actLockUntil || 0)) {
      return false;
    }
    if (this.freeCarrySpace() < 1) return false;
    if (!this._emptyMatBackoff) this._emptyMatBackoff = Object.create(null);
    if (world.tickCount < (this._emptyMatBackoff[matKey] || 0)) return false;

    const T = Sim.CONFIG.TILES;
    const matPred = (tile, sx, sy) => {
      if (!tile || tile.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(sx, sy))) return false;
      if (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE) return false;
      return tile.storage && (tile.storage[matKey] || 0) >= 1 && this.isFriendlyStorage(world, tile, sx, sy);
    };
    const storePos = !this.isExiled
      ? this.findHomeAnchoredStorage(world, matPred, Math.max(48, maxRad))
      : this.findNearestReachableStorage(world, maxRad, matPred);
    if (!storePos) {
      this._emptyMatBackoff[matKey] = world.tickCount + 45;
      return false;
    }
    const d = Math.abs(storePos.x - this.x) + Math.abs(storePos.y - this.y);
    if (d <= 1) {
      const st = world.grid[storePos.y][storePos.x].storage;
      const take = Math.min(needed, this.freeCarrySpace(), st[matKey] || 0);
      if (take <= 0) {
        this._emptyMatBackoff[matKey] = world.tickCount + 45;
        return false;
      }
      st[matKey] -= take;
      this.inventory[matKey] = (this.inventory[matKey] || 0) + take;
      this._matPickupKey = '';
      this._matPickupNeed = 0;
      this._matPickupX = -1;
      this._matPickupY = -1;
      this._matPickupUntil = 0;
      this.action = matKey === 'stone' ? 'Drawing stone from depot' : 'Fetching firewood from depot';
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }
    if (!this.moveAdjacentTo(world, storePos.x, storePos.y)) {
      this._matPickupKey = '';
      this._matPickupNeed = 0;
      this._matPickupX = -1;
      this._matPickupY = -1;
      this._matPickupUntil = 0;
      this.blacklistTarget(world, storePos.x, storePos.y, 120);
      return false;
    }
    this._matPickupKey = matKey;
    this._matPickupNeed = (this.inventory[matKey] || 0) + Math.min(needed, this.freeCarrySpace());
    this._matPickupX = storePos.x;
    this._matPickupY = storePos.y;
    this._matPickupUntil = world.tickCount + 75;
    this.action = matKey === 'stone' ? 'Heading to stone depot' : 'Heading to wood depot';
    return true;
  },

  stepCommittedMaterialPickup(world) {
    const key = this._matPickupKey;
    if (!key || !world || world.tickCount >= (this._matPickupUntil || 0)) {
      this._matPickupKey = '';
      this._matPickupNeed = 0;
      this._matPickupX = -1;
      this._matPickupY = -1;
      this._matPickupUntil = 0;
      return false;
    }
    if ((this.inventory[key] || 0) >= (this._matPickupNeed || 1) || this.freeCarrySpace() <= 0) {
      this._matPickupKey = '';
      this._matPickupNeed = 0;
      this._matPickupX = -1;
      this._matPickupY = -1;
      this._matPickupUntil = 0;
      return false;
    }
    const sx = this._matPickupX;
    const sy = this._matPickupY;
    if (!world.inBounds(sx, sy)) {
      this._matPickupKey = '';
      this._matPickupUntil = 0;
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const tile = world.grid[sy][sx];
    if (!tile || (tile.type !== T.WOOD_CRATE && tile.type !== T.STONE_GRANARY) ||
        !tile.storage || (tile.storage[key] || 0) < 1 || !this.isFriendlyStorage(world, tile, sx, sy)) {
      this._matPickupKey = '';
      this._matPickupUntil = 0;
      return false;
    }
    const d = Math.abs(sx - this.x) + Math.abs(sy - this.y);
    if (d <= 1) {
      const rem = Math.max(1, (this._matPickupNeed || 1) - (this.inventory[key] || 0));
      const take = Math.min(rem, this.freeCarrySpace(), tile.storage[key] || 0);
      this._matPickupKey = '';
      this._matPickupNeed = 0;
      this._matPickupX = -1;
      this._matPickupY = -1;
      this._matPickupUntil = 0;
      if (take <= 0) return false;
      tile.storage[key] -= take;
      this.inventory[key] = (this.inventory[key] || 0) + take;
      this.action = key === 'stone' ? 'Drawing stone from depot' : 'Fetching firewood from depot';
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }
    if (this.moveAdjacentTo(world, sx, sy)) {
      this.action = key === 'stone' ? 'Heading to stone depot' : 'Heading to wood depot';
      return true;
    }
    this.blacklistTarget(world, sx, sy, 120);
    this._matPickupKey = '';
    this._matPickupUntil = 0;
    return false;
  },

  depositMaterialToDepot(world, matKey, keepCount = 1, depotCap = 14, maxRad = 24) {
    const allowed = matKey === 'wood' || matKey === 'stone' || matKey === 'ore' || matKey === 'ingot' ||
                    matKey === 'hardwood' || matKey === 'ashlar' || matKey === 'curedLeather';
    if (!world || !allowed) return false;
    const carried = this.inventory[matKey] || 0;
    if (carried <= keepCount) return false;
    const T = Sim.CONFIG.TILES;
    const outdoorPred = (tile, sx, sy) => {
      if (tile.isIndoors || (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE)) return false;
      if (!tile.storage || !this.isFriendlyStorage(world, tile, sx, sy)) return false;
      return (tile.storage[matKey] || 0) < depotCap && world.getStorageUsed(tile.storage) < tile.type.cap;
    };
    const anyPred = (tile, sx, sy) => {
      if (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE) return false;
      if (!tile.storage || !this.isFriendlyStorage(world, tile, sx, sy)) return false;
      return (tile.storage[matKey] || 0) < depotCap && world.getStorageUsed(tile.storage) < tile.type.cap;
    };
    let storePos = !this.isExiled
      ? this.findHomeAnchoredStorage(world, outdoorPred, Math.max(48, maxRad))
      : this.findNearestReachableStorage(world, maxRad, outdoorPred);
    if (!storePos) {
      storePos = !this.isExiled
        ? this.findHomeAnchoredStorage(world, anyPred, Math.max(48, maxRad))
        : this.findNearestReachableStorage(world, maxRad, anyPred);
    }
    if (!storePos) {
      this.clearWorkErrand('depot_haul');
      return false;
    }
    const d = Math.abs(storePos.x - this.x) + Math.abs(storePos.y - this.y);
    if (d <= 1) {
      const tile = world.grid[storePos.y][storePos.x];
      const st = tile.storage;
      if (!st.ownerId) st.ownerId = this.id;
      const room = Math.min(depotCap - (st[matKey] || 0), tile.type.cap - world.getStorageUsed(st));
      const give = Math.min(room, carried - keepCount);
      if (give <= 0) {
        this.clearWorkErrand('depot_haul');
        return false;
      }
      this.inventory[matKey] -= give;
      st[matKey] = (st[matKey] || 0) + give;
      this.clearWorkErrand('depot_haul');
      this.action = matKey === 'stone' ? 'Stockpiling cut stone at depot' : 'Stacking hearth timber at woodpile';
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }
    if (!this.moveAdjacentTo(world, storePos.x, storePos.y)) {
      this.blacklistTarget(world, storePos.x, storePos.y, 120);
      this.clearWorkErrand('depot_haul');
      return false;
    }
    this.commitWorkErrand(world, 'depot_haul', 80, matKey, storePos.x, storePos.y);
    this.action = matKey === 'stone' ? 'Hauling stone to village depot' : 'Hauling timber to woodpile';
    return true;
  },

  handleStorageAndPreservation(world, log, isSecure = false) {
    const T = Sim.CONFIG.TILES;
    if (this.isEurekaChoreExempt && this.isEurekaChoreExempt(world)) return false;
    if (this.isHarvestHaulLocked && this.isHarvestHaulLocked(world)) {
      if (this.tryDepositCultivatorHarvest && this.tryDepositCultivatorHarvest(world)) return true;
      return false;
    }
    const inEveningLeisure = Boolean(
      (this.hasActiveEveningLeisureLock && this.hasActiveEveningLeisureLock(world)) ||
      this._actLockDomain === 'tavern' ||
      this._actLockDomain === 'dusk_hearth' ||
      world.tickCount < (this._leisureDwellUntil || 0)
    );
    if (inEveningLeisure && this.freeCarrySpace() > 1) {
      if (this.calling !== 'Provisioner' && !this.hasTrait('smokemaster')) return false;
      if (world.hour >= 17.5 && (this.inventory.berries || 0) <= 4) return false;
    }
    const skipCommunalMgmt = this.calling !== 'Provisioner' && this.calling !== 'Villager' &&
      !this.hasTrait('smokemaster') &&
      Boolean(this.isFoodCoveredBySpecialists && this.isFoodCoveredBySpecialists(world, this._npcs || world.npcs));

    // A. Collect finished cured Dried Rations off a friendly Drying Rack (ONLY when rations >= 3 ready & rack not on 150-tick check cooldown!)
    if (!skipCommunalMgmt &&
        !(this.shouldStaySheltered && this.shouldStaySheltered(world)) &&
        world.tickCount >= (this._rackCooldownUntil || 0) &&
        !this.isIntentBlocked(world, 'check_rack') &&
        !this.isActionBlocked(world, 'Checking drying rack') &&
        this.freeCarrySpace() >= 2) {
      const readyRack = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
        if (tile.type !== T.DRYING_RACK || !tile.storage) return false;
        const st = tile.storage;
        const readyMin = (world.season === 'Winter' && st.berries === 0) ? 1 : 3;
        const hasFinishedGame = (st.smokedMeat || 0) >= 1 || (st.curedLeather || 0) >= 1;
        if (st.rations < readyMin && !hasFinishedGame) return false;
        if ((world.tickCount - (st.lastCheckedTick || -999)) < 150) return false;
        return this.isFriendlyStorage(world, tile, sx, sy);
      }, 48);
      if (readyRack) {
        const d = Math.abs(readyRack.x - this.x) + Math.abs(readyRack.y - this.y);
        // Home-anchored vault check (or unconditional pickup when already adjacent!) so vault never drops out of radius mid-walk!
        const vault = d <= 1 ? true : this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE) return false;
          if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
          return world.getStorageUsed(tile.storage) < tile.type.cap;
        }, 72);
        if (vault) {
          if (d <= 1) {
            const rSt = world.grid[readyRack.y][readyRack.x].storage;
            let spaceLeft = this.freeCarrySpace();
            let collectedGame = false;
            if (spaceLeft > 0 && (rSt.curedLeather || 0) > 0) {
              const tL = Math.min(spaceLeft, rSt.curedLeather);
              rSt.curedLeather -= tL;
              this.inventory.curedLeather = (this.inventory.curedLeather || 0) + tL;
              spaceLeft -= tL;
              collectedGame = true;
            }
            if (spaceLeft > 0 && (rSt.smokedMeat || 0) > 0) {
              const tM = Math.min(spaceLeft, rSt.smokedMeat);
              rSt.smokedMeat -= tM;
              this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + tM;
              spaceLeft -= tM;
              collectedGame = true;
            }
            if (spaceLeft > 0 && (rSt.smokedFish || 0) > 0) {
              const tF = Math.min(spaceLeft, rSt.smokedFish);
              rSt.smokedFish -= tF;
              this.inventory.smokedFish = (this.inventory.smokedFish || 0) + tF;
              spaceLeft -= tF;
              collectedGame = true;
            }
            if (spaceLeft > 0 && rSt.rations > 0) {
              const take = Math.min(spaceLeft, rSt.rations);
              rSt.rations -= take;
              this.inventory.rations += take;
            }
            rSt.lastCheckedTick = world.tickCount;
            this._rackCooldownUntil = world.tickCount + 150;
            this.action = collectedGame ? 'Collecting smoked game & cured leather' : 'Collecting cured rations';
            this._didStationaryWork = true;
            if (Math.random() < 0.12) this.say(collectedGame ? 'Meat is smoked and hides are cured!' : 'Berries are dried! Moving them to storage.');
            this.moveCooldown = 3;
            return true;
          } else if (this.moveAdjacentTo(world, readyRack.x, readyRack.y)) {
            this._activeIntentTag = 'check_rack';
            this.action = 'Checking drying rack';
            return true;
          } else {
            this.blacklistTarget(world, readyRack.x, readyRack.y, 150);
          }
        } else {
          this._rackCooldownUntil = world.tickCount + 150;
        }
      } else if (this._arrivedIntentTag === 'check_rack' || this._justArrivedAction === 'Checking drying rack') {
        // Coworker already collected the cured rations while we walked over -> cooldown 150 ticks!
        this._rackCooldownUntil = world.tickCount + 150;
      }
    }

    // B0. v1.3.1 Shared Harvest Hauling Routine (grain, smokedMeat, curedLeather -> Estate Larder / Communal Store)
    const bakingGrainNow = Boolean(
      (this.calling === 'Provisioner' || (this.geniusRole === 'Cultivator' && world.season === 'Winter')) &&
      world.stats && (world.stats.storedRations || 0) < 20 &&
      (this.inventory.grain || 0) >= 1 &&
      (this.inventory.smokedMeat || 0) < 2 &&
      (this.inventory.curedLeather || 0) === 0
    );
    if (!bakingGrainNow && this.tryDepositCultivatorHarvest && this.tryDepositCultivatorHarvest(world)) {
      return true;
    }

    // B0b. v1.9.0b/v2.0.3 Process Freshly Hunted Raw Meat, Raw Hide & Raw Fish (smoke into smokedMeat/smokedFish, tan into curedLeather!)
    if (((this.inventory.rawMeat || 0) > 0 || (this.inventory.rawHide || 0) > 0 || (this.inventory.rawFish || 0) > 0) &&
        this.tryProcessRawGame && this.tryProcessRawGame(world, log)) {
      return true;
    }

    // B. Stash surplus Dried Rations (> 2 in pocket, or >= 1 for Hoarder!) into friendly Stone Granary or Wood Crate (Hoarder prefers private home store!)
    const rationKeep = this.hasTrait('hoarder') ? 1 : 2;
    if (this.inventory.rations > rationKeep && !this.isIntentBlocked(world, 'stash_rations')) {
      const wantHomeOnly = this.hasTrait('hoarder') && this.homeRoomId > 0;
      let vault = wantHomeOnly ? this.findHomeAnchoredStorage(world, (tile) => {
        if (!tile.isIndoors || tile.roomId !== this.homeRoomId) return false;
        const cap = world.getEffectiveStorageCap ? world.getEffectiveStorageCap(tile) : tile.type.cap;
        return world.getStorageUsed(tile.storage) < cap;
      }, 72) : null;
      if (!vault) {
        vault = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE && tile.type !== T.STOREHOUSE && tile.type !== T.GRAIN_SILO) return false;
          if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
          const cap = world.getEffectiveStorageCap ? world.getEffectiveStorageCap(tile) : tile.type.cap;
          return world.getStorageUsed(tile.storage) < cap;
        }, 72);
      }
      if (vault) {
        const d = Math.abs(vault.x - this.x) + Math.abs(vault.y - this.y);
        if (d <= 1) {
          const vTile = world.grid[vault.y][vault.x];
          const st = vTile.storage;
          if (!st.ownerId) st.ownerId = this.id;
          const vCap = world.getEffectiveStorageCap ? world.getEffectiveStorageCap(vTile) : vTile.type.cap;
          const space = vCap - world.getStorageUsed(st);
          const give = Math.min(space, this.inventory.rations - 1);
          if (give > 0) {
            this.inventory.rations -= give;
            st.rations += give;
            this.action = (vault && world.grid[vault.y][vault.x].roomId === this.homeRoomId && this.hasTrait('hoarder'))
              ? 'Hoarding rations at home'
              : 'Stashing dried rations';
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          }
        } else if (this.moveAdjacentTo(world, vault.x, vault.y)) {
          this._activeIntentTag = 'stash_rations';
          this.action = 'Hauling rations to granary';
          return true;
        } else {
          this.blacklistTarget(world, vault.x, vault.y, 150);
        }
      }
    }

    // B2. Stash excess firewood (> 3 logs) into friendly home/camp Crate or Granary for Deep Winter (skip if actively hauling wood for committed Drying Rack / Crate or woodwork repair)!
    const holdingWoodForCommittedBuild =
      (this._errandDomain === 'camp_storage' && world.tickCount < this._errandUntil &&
        (this._errandStruct === T.DRYING_RACK.name || this._errandStruct === T.WOOD_CRATE.name)) ||
      ((this._errandDomain === 'home_furnish' || this._errandDomain === 'light_repair') &&
        world.tickCount < this._errandUntil && this.inventory.wood > 0) ||
      (world.tickCount < (this._repairWoodReservedUntil || 0) && this.inventory.wood > 0) ||
      this._activeIntentTag === 'home_furnish' ||
      this._activeIntentTag === 'light_repair';
    if (this.inventory.wood > 3 && !holdingWoodForCommittedBuild && !this.isIntentBlocked(world, 'stash_wood')) {
      const wantHomeWood = this.hasTrait('hoarder') && this.homeRoomId > 0;
      let woodStore = wantHomeWood ? this.findHomeAnchoredStorage(world, (tile) => {
        if (!tile.isIndoors || tile.roomId !== this.homeRoomId) return false;
        const cap = world.getEffectiveStorageCap ? world.getEffectiveStorageCap(tile) : tile.type.cap;
        return tile.storage.wood < 16 && world.getStorageUsed(tile.storage) < cap;
      }, 72) : null;
      if (!woodStore) {
        woodStore = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.type !== T.WOOD_CRATE && tile.type !== T.STONE_GRANARY) return false;
          if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
          const cap = world.getEffectiveStorageCap ? world.getEffectiveStorageCap(tile) : tile.type.cap;
          return tile.storage.wood < 14 && world.getStorageUsed(tile.storage) < cap;
        }, 72);
      }
      if (woodStore) {
        const d = Math.abs(woodStore.x - this.x) + Math.abs(woodStore.y - this.y);
        if (d <= 1) {
          const wTile = world.grid[woodStore.y][woodStore.x];
          const st = wTile.storage;
          if (!st.ownerId) st.ownerId = this.id;
          const wCap = world.getEffectiveStorageCap ? world.getEffectiveStorageCap(wTile) : wTile.type.cap;
          const space = Math.min(14 - st.wood, wCap - world.getStorageUsed(st));
          const give = Math.min(space, this.inventory.wood - 2);
          if (give > 0) {
            this.inventory.wood -= give;
            st.wood += give;
            this.action = 'Stacking winter firewood';
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          }
        } else if (this.moveAdjacentTo(world, woodStore.x, woodStore.y)) {
          this._activeIntentTag = 'stash_wood';
          this.action = 'Hauling logs to woodpile';
          return true;
        } else {
          this.blacklistTarget(world, woodStore.x, woodStore.y, 150);
        }
      }
    }

    // C. Have surplus raw berries (> 2) -> Preserve them or store them (never interrupt an active quarry_trek mid-walk!)
    if (this._actLockDomain === 'quarry_trek' && world.tickCount < (this._actLockUntil || 0)) {
      return false;
    }
    if (this.isHarvestHaulLocked && this.isHarvestHaulLocked(world)) {
      if (this.tryDepositCultivatorHarvest && this.tryDepositCultivatorHarvest(world)) return true;
      return false;
    }
    // v2.9.6h: Provisioners (and Cultivators in shortage/Winter) bake piled-up grain into dried travel rations!
    const stGrainBake = world.stats || {};
    const wantBakeGrain = (this.calling === 'Provisioner' || (this.geniusRole === 'Cultivator' && world.season === 'Winter')) &&
      (stGrainBake.storedRations || 0) < 20 &&
      ((stGrainBake.storedGrain || 0) >= 16 || (this.inventory.grain || 0) >= 1);
    if (wantBakeGrain) {
      if ((this.inventory.grain || 0) >= 1) {
        const fireSpot = this.findNearestReachableTile(world, T.HEARTH, 16, (t) => t.fuel > 0 || t.temp >= 28) ||
          (T.SMOKEHOUSE ? this.findNearestReachableTile(world, T.SMOKEHOUSE, 20) : null) ||
          this.findNearestReachableTile(world, T.CAMPFIRE, 16, (t) => t.fuel > 0 || t.temp >= 28);
        if (fireSpot) {
          const fd = Math.abs(fireSpot.x - this.x) + Math.abs(fireSpot.y - this.y);
          if (fd <= 1) {
            this.inventory.grain = Math.max(0, (this.inventory.grain || 0) - 1);
            this.inventory.rations = (this.inventory.rations || 0) + 2;
            if (world.stats) world.stats.lifetimeCured = (world.stats.lifetimeCured || 0) + 2;
            this.action = 'Baking grain into travel rations';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, fireSpot.x, fireSpot.y)) {
            this.action = 'Heading to hearth to bake grain rations';
            return true;
          }
        }
      } else if (this.freeCarrySpace() >= 2 && (stGrainBake.storedGrain || 0) >= 16) {
        const grainStore = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (!tile.storage || (tile.storage.grain || 0) < 6) return false;
          if (tile.type !== T.GRAIN_SILO && tile.type !== T.STOREHOUSE && tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE) return false;
          return tile.type === T.GRAIN_SILO || tile.type === T.STOREHOUSE || !tile.isIndoors || this.isFriendlyStorage(world, tile, sx, sy);
        }, 72);
        if (grainStore) {
          const gd = Math.abs(grainStore.x - this.x) + Math.abs(grainStore.y - this.y);
          if (gd <= 1) {
            const gst = world.grid[grainStore.y][grainStore.x].storage;
            const takeG = Math.min(2, gst.grain || 0, this.freeCarrySpace());
            if (takeG > 0) {
              gst.grain -= takeG;
              this.inventory.grain = (this.inventory.grain || 0) + takeG;
              this.action = 'Fetching grain to bake rations';
              this._didStationaryWork = true;
              this.moveCooldown = 3;
              return true;
            }
          } else if (this.moveAdjacentTo(world, grainStore.x, grainStore.y)) {
            this.action = 'Fetching grain to bake rations';
            return true;
          }
        }
      }
    }
    // v3.4.3: Suppress camp berry-stashing & curing fetches while retreating home from snow/cold, tending hearth, or building curing fire
    const curTileHsp = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    const buildingCuringFire = Boolean(
      (this._actLockDomain === 'curing_wood' && world.tickCount < (this._actLockUntil || 0)) ||
      (this.getActiveTaskCommit && this.getActiveTaskCommit(world) === 'curing_fire_build')
    );
    const inColdOrHomeRetreat = Boolean(
      this._warmthRetreatLock || this.warmingUpIndoors ||
      (this.shouldStaySheltered && this.shouldStaySheltered(world)) ||
      (world.weather === 'Snow' && this.warmth < 65) ||
      (world.season === 'Winter' && this.warmth < 55) ||
      (world.weather === 'Rain' && this.homeRoomId > 0 && (
        (this._rainShelterUntil || 0) > world.tickCount ||
        (this._indoorDwellUntil || 0) > world.tickCount ||
        /^(Heading home out of the rain|Dry indoors while it rains)/i.test(this.action || '')
      )) ||
      this._errandDomain === 'home_furnish' ||
      this._activeIntentTag === 'home_hearth' ||
      /^(Heading home out of the snow|Heading home out of the rain|Dry indoors while it rains|Retreating home for warmth|Tending indoor|Heading to tend indoor hearth|Adding home storage|Tending cemetery graves|Preparing burial)/i.test(this.action || '')
    );

    // v3.4.2: Compute curing backlog & Quartermaster CURE_SURPLUS directive early
    const stCure = world.stats || {};
    const cureDirMult = world.getDirectivePriorityMult ? world.getDirectivePriorityMult('food', 'CURE_SURPLUS') : 1.0;
    const rawSurplusPre = (stCure.storedBerries || 0) + (stCure.storedRawMeat || 0) + (stCure.storedRawFish || 0);
    const dryStoredPre = (stCure.storedRations || 0) + (stCure.storedSmokedMeat || 0) + (stCure.storedSmokedFish || 0);
    const dryTargetPre = Math.max(30, ((this._npcs && this._npcs.length) || 12) * 2);
    const highRawBacklog = rawSurplusPre >= 24 ||
      (cureDirMult > 1.5 && rawSurplusPre >= 12) ||
      (rawSurplusPre >= 16 && dryStoredPre < dryTargetPre);

    // v3.4.2: Proactive raw-berry fetch from storage -> drying rack when raw surplus piles up
    if (!inColdOrHomeRetreat && !buildingCuringFire && highRawBacklog && (this.inventory.berries || 0) < 2 && this.freeCarrySpace() >= 2 &&
        (this.calling === 'Provisioner' || this.hasTrait('smokemaster') || this.calling === 'Villager' || cureDirMult > 1.5) &&
        world.tickCount >= (this._rackCooldownUntil || 0) &&
        !(this.shouldStaySheltered && this.shouldStaySheltered(world))) {
      const openRack = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
        if ((tile.type !== T.DRYING_RACK && tile.type !== T.SMOKEHOUSE) || !this.isFriendlyStorage(world, tile, sx, sy)) return false;
        return (tile.storage.berries + tile.storage.rations) < tile.type.cap;
      }, 48);
      if (openRack) {
        const rawStore = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (!tile.storage || (tile.storage.berries || 0) < 4) return false;
          if (tile.type !== T.WOOD_CRATE && tile.type !== T.STONE_GRANARY && tile.type !== T.STOREHOUSE) return false;
          return tile.type === T.STOREHOUSE || !tile.isIndoors || this.isFriendlyStorage(world, tile, sx, sy);
        }, 48);
        if (rawStore) {
          const rsd = Math.abs(rawStore.x - this.x) + Math.abs(rawStore.y - this.y);
          if (rsd <= 1) {
            const rst = world.grid[rawStore.y][rawStore.x].storage;
            const takeB = Math.min(4, rst.berries || 0, this.freeCarrySpace());
            if (takeB > 0) {
              rst.berries -= takeB;
              this.inventory.berries = (this.inventory.berries || 0) + takeB;
              this.action = 'Fetching surplus berries to cure';
              this._didStationaryWork = true;
              this.moveCooldown = 2;
              return true;
            }
          } else if (this.moveAdjacentTo(world, rawStore.x, rawStore.y)) {
            this.action = 'Fetching surplus berries to cure';
            return true;
          }
        }
      }
    }

    const minRackLoadCarry = (highRawBacklog && (this.calling === 'Provisioner' || this.hasTrait('smokemaster') || cureDirMult > 1.5)) ? 1 : 2;
    if (this.inventory.berries >= minRackLoadCarry) {
      // 1. Load a friendly Drying Rack or Smokehouse with open capacity
      const allowRackLoad = this.isCommonfolk || this.calling === 'Provisioner' ||
        highRawBacklog ||
        (this.memory.spoilAwareness >= 0.35 && this.inventory.berries > 2);
      if (!buildingCuringFire && allowRackLoad &&
          world.tickCount >= (this._rackCooldownUntil || 0) &&
          !this.isIntentBlocked(world, 'hang_rack') &&
          !this.isActionBlocked(world, 'Taking berries to drying rack')) {
        const rack = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if ((tile.type !== T.DRYING_RACK && tile.type !== T.SMOKEHOUSE) || !this.isFriendlyStorage(world, tile, sx, sy)) return false;
          const st = tile.storage;
          return (st.berries + st.rations) < tile.type.cap;
        }, 48);
        if (rack) {
          const d = Math.abs(rack.x - this.x) + Math.abs(rack.y - this.y);
          if (d <= 1) {
            const rTile = world.grid[rack.y][rack.x];
            const st = rTile.storage;
            if (!st.ownerId) st.ownerId = this.id;
            const space = rTile.type.cap - (st.berries + st.rations);
            const keepForSelf = (this.inventory.berries <= 1 && (this.calling === 'Provisioner' || this.hasTrait('smokemaster'))) ? 0 : 1;
            const give = Math.min(space, this.inventory.berries - keepForSelf);
            if (give > 0) {
              this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - give);
              st.berries += give;
              st.lastCheckedTick = world.tickCount;
              const stAll = world.stats || {};
              const edibleAll = (stAll.storedBerries || 0) + (stAll.storedRations || 0) + (stAll.storedGrain || 0) + (stAll.storedSmokedMeat || 0);
              const popEst = Math.max(1, (this._npcs && this._npcs.length) || 1);
              const lowWinterReserves = (edibleAll / popEst) < 10.0;
              this._rackCooldownUntil = world.tickCount + ((highRawBacklog || cureDirMult > 1.5 || (lowWinterReserves && (this.hasTrait('smokemaster') || this.calling === 'Provisioner'))) ? 24 : 150);
              if (this.hasTrait('smokemaster') || this.calling === 'Provisioner') {
                st.smokemasterUntil = world.tickCount + 300;
                if (!lowWinterReserves && !highRawBacklog && cureDirMult <= 1.5) {
                  this.extendCd(Sim.CD.PROVISION_RACK, world.tickCount + 90);
                }
              }
              this.action = 'Hanging berries to dry';
              this._didStationaryWork = true;
              if (Math.random() < 0.12) this.say('Smoking berries by the fire so they last!');
              this.moveCooldown = 3;
              return true;
            }
            this._rackCooldownUntil = world.tickCount + 150;
          } else if (this.moveAdjacentTo(world, rack.x, rack.y)) {
            this._activeIntentTag = 'hang_rack';
            this.action = 'Taking berries to drying rack';
            return true;
          } else {
            this.blacklistTarget(world, rack.x, rack.y, 150);
          }
        }
      }

      // 2. Otherwise stash in friendly Stone Granary (preferred) or Wood Crate (suppressed during cold/snow/rain retreat, curing-fire build, or cooldown!)
      if (!buildingCuringFire && !this.isIntentBlocked(world, 'stash_berries') &&
          world.tickCount >= (this._stashBerryCooldownUntil || 0)) {
        if (inColdOrHomeRetreat) {
          // Only allow stashing into own indoor home storage once warm indoors — never pull retreating NPCs back outside!
          const warmInsideHome = Boolean(
            curTileHsp && curTileHsp.isIndoors && this.isInMyEstate && this.isInMyEstate(world, curTileHsp.roomId) &&
            this.warmth >= 55 && !this.warmingUpIndoors
          );
          if (warmInsideHome) {
            const homeStore = this.findHomeAnchoredStorage(world, (tile) => {
              if (!tile.isIndoors || !this.isInMyEstate(world, tile.roomId)) return false;
              if (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE) return false;
              return world.getStorageUsed(tile.storage) < tile.type.cap;
            }, 14);
            if (homeStore) {
              const hd = Math.abs(homeStore.x - this.x) + Math.abs(homeStore.y - this.y);
              if (hd <= 1) {
                const tile = world.grid[homeStore.y][homeStore.x];
                const st = tile.storage;
                if (!st.ownerId) st.ownerId = this.id;
                const space = tile.type.cap - world.getStorageUsed(st);
                const give = Math.min(space, this.inventory.berries - 1);
                if (give > 0) {
                  this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - give);
                  st.berries += give;
                  this.action = 'Stored berries at home';
                  if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
                  this._stashBerryCooldownUntil = 0;
                  this._didStationaryWork = true;
                  this.moveCooldown = 3;
                  return true;
                }
                if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
                this._stashBerryCooldownUntil = world.tickCount + 45;
              } else if (this.moveAdjacentTo(world, homeStore.x, homeStore.y)) {
                this.action = 'Stashing berries at home';
                if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'stash_berries', 45, 'Stashing berries at home');
                return true;
              } else {
                if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
                this._stashBerryCooldownUntil = world.tickCount + 45;
                this.blacklistTarget(world, homeStore.x, homeStore.y, 150);
              }
            } else {
              if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
              this._stashBerryCooldownUntil = world.tickCount + 45;
            }
          } else {
            if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
            this._stashBerryCooldownUntil = world.tickCount + 45;
          }
        } else {
        const store = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.type !== T.STONE_GRANARY && tile.type !== T.WOOD_CRATE) return false;
          if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
          return world.getStorageUsed(tile.storage) < tile.type.cap;
        }, 72);
        if (store) {
          const d = Math.abs(store.x - this.x) + Math.abs(store.y - this.y);
          if (d <= 1) {
            const tile = world.grid[store.y][store.x];
            const st = tile.storage;
            if (!st.ownerId) st.ownerId = this.id;
            const space = tile.type.cap - world.getStorageUsed(st);
            const give = Math.min(space, this.inventory.berries - 1);
            if (give > 0) {
              this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - give);
              st.berries += give;
              this.action = `Stored berries in ${tile.type.name}`;
              if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
              this._stashBerryCooldownUntil = 0;
              this._didStationaryWork = true;
              this.moveCooldown = 3;
              return true;
            }
            if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
            this._stashBerryCooldownUntil = world.tickCount + 45;
          } else if (this.moveAdjacentTo(world, store.x, store.y)) {
            this._activeIntentTag = 'stash_berries';
            this.action = 'Stashing berries in camp';
            if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'stash_berries', 45, 'Stashing berries in camp');
            return true;
          } else {
            if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
            this._stashBerryCooldownUntil = world.tickCount + 45;
            this.blacklistTarget(world, store.x, store.y, 150);
          }
        } else {
          if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
          this._stashBerryCooldownUntil = world.tickCount + 45;
        }
        }
      }
    }

    // C2. Curing Fire & Hearth Tending (v1.1.2):
    // - Strict wood precondition (or chain "Gathering wood for curing fire" FIRST for Provisioners/Smokemasters!)
    // - 35% fuel trigger hysteresis -> refueled up to 100% max fuel + 180-tick cooldown so NPCs never ping-pong!
    const arrivedToBuildStorage = this._arrivedIntentTag === 'camp_storage' || this._activeIntentTag === 'camp_storage';
    if (!skipCommunalMgmt && !arrivedToBuildStorage &&
        world.tickCount >= (this._tendCuringCooldownUntil || 0) &&
        !this.isIntentBlocked(world, 'tend_curing_fire') &&
        !this.isActionBlocked(world, 'Heading to tend curing fire')) {
      const canFetchCuringWood = (this.calling === 'Provisioner' || this.hasTrait('smokemaster')) && this.freeCarrySpace() >= 1;
      if (this.inventory.wood >= 1 || canFetchCuringWood) {
        const coldRack = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          if (tile.type !== T.DRYING_RACK || !tile.storage) return false;
          if ((tile.storage.berries + (tile.storage.rawMeat || 0) + (tile.storage.rawHide || 0) + (tile.storage.rawFish || 0)) <= 0) return false;
          if (!tile.isIndoors && (world.weather === 'Rain' || world.weather === 'Snow')) return false;
          return this.isFriendlyStorage(world, tile, sx, sy);
        }, 48);
        if (coldRack) {
          let fireSpot = null;
          let isAsh = false;
          let neededWood = 1;
          for (let dy = -2; dy <= 2 && !fireSpot; dy++) {
            for (let dx = -2; dx <= 2 && !fireSpot; dx++) {
              const fx = coldRack.x + dx;
              const fy = coldRack.y + dy;
              if (!world.inBounds(fx, fy)) continue;
              const ft = world.grid[fy][fx];
              if (ft.isIndoors && ft.roomId > 0 && !this.hasTrait('bloodthirsty') &&
                  world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(ft.roomId)) {
                continue;
              }
              if (ft.type === T.CAMPFIRE || ft.type === T.HEARTH) {
                const maxFuel = ft.type.fuel || (ft.type === T.HEARTH ? 240 : 170);
                // Only trigger tending when fire fuel drops below 35%!
                if (ft.fuel < maxFuel * 0.35) {
                  fireSpot = { x: fx, y: fy };
                  neededWood = 1;
                }
              } else if (ft.type === T.ASH && !ft.isIndoors && coldRack.temp < 23) {
                if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(fx, fy)) {
                  if (this.checkCrimeSceneDiscovery && this.checkCrimeSceneDiscovery(world, this._npcs || world.npcs, log)) return true;
                  continue;
                }
                if (world.roadGrid && world.roadGrid[fy * world.w + fx] > 0) continue;
                if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(fx, fy, true)) continue;
                if (world._zonedTileCount > 0 && world.zoneGrid) {
                  const az = world.zoneGrid[fy * world.w + fx];
                  if (az === 1 || az === 2 || az === 4 || az === 5) continue;
                }
                let ashSafe = true;
                for (let cdy = -3; cdy <= 3 && ashSafe; cdy++) {
                  const ny = fy + cdy;
                  if (ny < 0 || ny >= world.h) continue;
                  for (let cdx = -3; cdx <= 3; cdx++) {
                    const nx = fx + cdx;
                    if (nx < 0 || nx >= world.w) continue;
                    const nt = world.grid[ny][nx];
                    const ntp = nt.type;
                    if (ntp === T.CAMPFIRE && !nt.isIndoors && (nx !== fx || ny !== fy)) {
                      ashSafe = false;
                      break;
                    }
                    if (Math.abs(cdx) <= 2 && Math.abs(cdy) <= 2 &&
                        (ntp === T.WOOD_WALL || ntp === T.HARDWOOD_WALL || Sim.isAnyDoorTile(ntp) ||
                         (world.roomGrid && world.roomGrid[ny * world.w + nx] > 0))) {
                      ashSafe = false;
                      break;
                    }
                  }
                }
                if (!ashSafe) continue;
                fireSpot = { x: fx, y: fy };
                isAsh = true;
                neededWood = 2;
              }
            }
          }
          if (fireSpot) {
            if (this.inventory.wood < neededWood) {
              if (canFetchCuringWood && this.freeCarrySpace() >= 1) {
                if (this.seekAndHarvest(world, T.TREE, 'Gathering wood for curing fire', log, false)) {
                  this.setActivityLock('curing_wood', world.tickCount + 95, this._targetX, this._targetY, 'Gathering wood for curing fire');
                  return true;
                }
              }
              // Cannot refuel without wood -> put tending on 180-tick cooldown instead of walking empty-handed!
              this._tendCuringCooldownUntil = world.tickCount + 180;
            } else {
              const d = Math.abs(fireSpot.x - this.x) + Math.abs(fireSpot.y - this.y);
              if (d <= 1) {
                if (isAsh) {
                  if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(fireSpot.x, fireSpot.y)) {
                    if (this.checkCrimeSceneDiscovery && this.checkCrimeSceneDiscovery(world, this._npcs || world.npcs, log)) return true;
                    this._tendCuringCooldownUntil = world.tickCount + 180;
                    return false;
                  }
                  if (this.inventory.wood < 2) {
                    this._tendCuringCooldownUntil = world.tickCount + 180;
                  } else {
                    let relightSafe = !(world.roadGrid && world.roadGrid[fireSpot.y * world.w + fireSpot.x] > 0) &&
                      !(world.isTileInCemeteryZone && world.isTileInCemeteryZone(fireSpot.x, fireSpot.y, true)) &&
                      (!world.canPlaceOutdoorCampfireAt || world.canPlaceOutdoorCampfireAt(fireSpot.x, fireSpot.y));
                    if (relightSafe && world._zonedTileCount > 0 && world.zoneGrid) {
                      const rz = world.zoneGrid[fireSpot.y * world.w + fireSpot.x];
                      if (rz === 1 || rz === 2 || rz === 4 || rz === 5) relightSafe = false;
                    }
                    for (let cdy = -3; cdy <= 3 && relightSafe; cdy++) {
                      const ny = fireSpot.y + cdy;
                      if (ny < 0 || ny >= world.h) continue;
                      for (let cdx = -3; cdx <= 3; cdx++) {
                        const nx = fireSpot.x + cdx;
                        if (nx < 0 || nx >= world.w) continue;
                        const nt = world.grid[ny][nx];
                        const ntp = nt.type;
                        if (ntp === T.CAMPFIRE && !nt.isIndoors && (nx !== fireSpot.x || ny !== fireSpot.y)) {
                          relightSafe = false;
                          break;
                        }
                        if (Math.abs(cdx) <= 2 && Math.abs(cdy) <= 2 &&
                            (ntp === T.WOOD_WALL || ntp === T.HARDWOOD_WALL || Sim.isAnyDoorTile(ntp) ||
                             (world.roomGrid && world.roomGrid[ny * world.w + nx] > 0))) {
                          relightSafe = false;
                          break;
                        }
                      }
                    }
                    if (!relightSafe) {
                      this._tendCuringCooldownUntil = world.tickCount + 180;
                      return false;
                    }
                    if (this.memory.fireFear >= 0.35) {
                      this.clearGrassRing(world, fireSpot.x, fireSpot.y, 1);
                    }
                    world.setTile(fireSpot.x, fireSpot.y, T.CAMPFIRE);
                    world.grid[fireSpot.y][fireSpot.x].fuel = T.CAMPFIRE.fuel || 170;
                    this.inventory.wood -= 2;
                    this._tendCuringCooldownUntil = world.tickCount + 180;
                    this.action = 'Relit curing fire!';
                    if (Math.random() < 0.15) this.say('Relit the smoking fire so racked berries cure!');
                    if (this.hasTrait('smokemaster') || this.calling === 'Provisioner') {
                      const rSt = world.grid[coldRack.y][coldRack.x].storage;
                      if (rSt) rSt.smokemasterUntil = world.tickCount + 300;
                    }
                    this._didStationaryWork = true;
                    this.moveCooldown = 3;
                    return true;
                  }
                } else {
                  const ft = world.grid[fireSpot.y][fireSpot.x];
                  const maxFuel = ft.type.fuel || (ft.type === T.HEARTH ? 240 : 170);
                  if (ft.fuel >= maxFuel * 0.85 || this.inventory.wood < 1) {
                    this._tendCuringCooldownUntil = world.tickCount + 180;
                  } else {
                    // Refuel all the way up to 100% max fuel!
                    ft.fuel = maxFuel;
                    if (ft.type === T.HEARTH) ft.temp = 240;
                    this.inventory.wood -= 1;
                    this._tendCuringCooldownUntil = world.tickCount + 180;
                    this.action = 'Feeding curing fire';
                    if (Math.random() < 0.12) this.say('Tossing wood on the fire so berries dry!');
                    if (this.hasTrait('smokemaster') || this.calling === 'Provisioner') {
                      const rSt = world.grid[coldRack.y][coldRack.x].storage;
                      if (rSt) rSt.smokemasterUntil = world.tickCount + 300;
                    }
                    this._didStationaryWork = true;
                    this.moveCooldown = 3;
                    return true;
                  }
                }
              } else if (this.moveAdjacentTo(world, fireSpot.x, fireSpot.y)) {
                this._activeIntentTag = 'tend_curing_fire';
                this.action = 'Heading to tend curing fire';
                return true;
              } else {
                this.blacklistTarget(world, fireSpot.x, fireSpot.y, 150);
                this._tendCuringCooldownUntil = world.tickCount + 180;
              }
            }
          } else if (this._arrivedIntentTag === 'tend_curing_fire' || this._justArrivedAction === 'Heading to tend curing fire') {
            // Neighbor already refueled the curing fire while we walked over -> cooldown 180 ticks!
            this._tendCuringCooldownUntil = world.tickCount + 180;
          }
        } else if (this._arrivedIntentTag === 'tend_curing_fire' || this._justArrivedAction === 'Heading to tend curing fire') {
          this._tendCuringCooldownUntil = world.tickCount + 180;
        }
      } else if (this._arrivedIntentTag === 'tend_curing_fire' || this._justArrivedAction === 'Heading to tend curing fire') {
        this._tendCuringCooldownUntil = world.tickCount + 180;
      }
    }

    // D. BUILD STORAGE & PRESERVATION STRUCTURES AROUND HEARTHS OR OUTDOOR CAMPFIRES!
    if (skipCommunalMgmt) return false;
    if (this.homeProject || this.bridgeTarget || this.isErrandLockedToOther(world, 'camp_storage')) return false;
    const committedStorageBuild = this._errandDomain === 'camp_storage' && world.tickCount < this._errandUntil;
    if (isSecure && !committedStorageBuild) return false;

    const campSearchRad = committedStorageBuild ? 28 : 16;
    let camp = null;
    // Prefer an outdoor lit CAMPFIRE first so Drying Racks cure berries outdoors on open village commons!
    if ((this.isCommonfolk || this.calling === 'Provisioner' || this.calling === 'Mason')) {
      camp = this.findNearestReachableTile(world, T.CAMPFIRE, 24, (t) => !t.isIndoors && t.fuel > 0);
    }
    if (!camp && (this.isCommonfolk || this.calling === 'Provisioner' || this.calling === 'Mason') &&
        world.boardingHalls && world.boardingHalls.length > 0) {
      const bhAnchor = world.boardingHalls[0];
      if (bhAnchor.hearthX >= 0 && world.inBounds(bhAnchor.hearthX, bhAnchor.hearthY)) {
        const bht = world.grid[bhAnchor.hearthY][bhAnchor.hearthX];
        if (bht && bht.type === T.HEARTH && !bht.onFire) {
          camp = { x: bhAnchor.hearthX, y: bhAnchor.hearthY };
        }
      }
    }
    if (!camp && this.homeRoomId > 0 && world.getEstateByRoomId) {
      const myEst = world.getEstateByRoomId(this.homeRoomId);
      const rIds = (myEst && myEst.roomIds && myEst.roomIds.length > 0) ? myEst.roomIds : [this.homeRoomId];
      for (let ri = 0; ri < rIds.length && !camp; ri++) {
        const rm = world.getRoomById ? world.getRoomById(rIds[ri]) : null;
        if (!rm) continue;
        for (let hy = rm.minY; hy <= rm.maxY && !camp; hy++) {
          for (let hx = rm.minX; hx <= rm.maxX; hx++) {
            const ht = world.grid[hy][hx];
            if (ht.isIndoors && ht.roomId === rm.id && ht.type === T.HEARTH && !ht.onFire && (ht.fuel > 0 || ht.temp >= 20)) {
              camp = { x: hx, y: hy };
              break;
            }
          }
        }
      }
    }
    if (!camp) {
      camp = this.findNearestReachableTile(world, T.HEARTH, campSearchRad, (t) => t.fuel > 0 || t.temp >= 20) ||
             this.findNearestReachableTile(world, T.CAMPFIRE, campSearchRad, (t) => !t.isIndoors);
    }
    if (!camp && committedStorageBuild && world.inBounds(this._errandCampX, this._errandCampY)) {
      camp = { x: this._errandCampX, y: this._errandCampY };
    }
    if (!camp) return false;

    // v1.1.6: Finish an already-committed camp storage build (90-tick lock) before re-rolling or abandoning mid-haul!
    const isTavernkeepWithHall = this.calling === 'Tavernkeep' && world.tavern && world.tavernEstateId > 0;
    if (committedStorageBuild && this._errandStruct) {
      if (this._errandStruct === T.DRYING_RACK.name) {
        if (this.tryBuildStorageStructure(world, camp, T.DRYING_RACK, 2, 'wood', 1, log)) return true;
      } else if (this._errandStruct === T.STONE_GRANARY.name && !isTavernkeepWithHall) {
        const gNeed = this.evaluateCommunalStorageNeed(world, camp.x, camp.y, T.STONE_GRANARY);
        const lockedCrateUpgrade = world.inBounds(this._errandSpotX, this._errandSpotY) &&
          world.grid[this._errandSpotY][this._errandSpotX].type === T.WOOD_CRATE &&
          gNeed.villageOutdoorGranaries < gNeed.maxVillageGranaries;
        if (gNeed.allowed || lockedCrateUpgrade) {
          if (this.tryBuildStorageStructure(world, camp, T.STONE_GRANARY, 3, 'stone', 4, log)) return true;
        }
      } else if (this._errandStruct === T.WOOD_CRATE.name && !isTavernkeepWithHall) {
        const cNeed = this.evaluateCommunalStorageNeed(world, camp.x, camp.y, T.WOOD_CRATE);
        if (cNeed.allowed) {
          if (this.tryBuildStorageStructure(world, camp, T.WOOD_CRATE, 2, 'wood', 3, log)) return true;
        }
      }
      this.clearWorkErrand('camp_storage');
    }

    // Invention 1: DRYING RACK (Strictly OUTDOORS on village commons, 3-4 tiles clear of Boarding Hall doors!)
    const canBuildRack = this.memory.spoilAwareness >= 0.30 || world.season === 'Autumn' ||
      this.calling === 'Provisioner' ||
      (world.day >= 2 && (this.isCommonfolk || this.calling === 'Mason') && world.boardingHalls && world.boardingHalls.length > 0);
    if (canBuildRack) {
      const hasZonesRack = Boolean(world._zonedTileCount > 0 && world.zoneGrid);
      const craftCntRack = hasZonesRack
        ? (world._zoneCounts ? world._zoneCounts.craft : (world.getZoneCounts ? world.getZoneCounts().craft : 0))
        : 0;
      let rackCamp = null;
      if (hasZonesRack) {
        if (craftCntRack > 0) {
          rackCamp = this.findNearestReachableTile(world, T.CAMPFIRE, 56, (t, tx, ty) => !t.isIndoors && t.fuel > 0 && world.zoneGrid[ty * world.w + tx] === 3);
        } else {
          rackCamp = this.findNearestReachableTile(world, T.CAMPFIRE, 40, (t, tx, ty) => !t.isIndoors && t.fuel > 0 && world.zoneGrid[ty * world.w + tx] === 0);
        }
      } else {
        rackCamp = this.findNearestReachableTile(world, T.CAMPFIRE, 24, (t) => !t.isIndoors && t.fuel > 0);
      }
      const allowBuildCuringFire = hasZonesRack
        ? ((world.day >= 2 || craftCntRack > 0) && (this.calling === 'Provisioner' || this.calling === 'Mason' || this.isCommonfolk || craftCntRack > 0))
        : (world.day >= 2 && (this.calling === 'Provisioner' || this.calling === 'Mason' || this.isCommonfolk));
      let anotherBuildingCuringFire = false;
      if (!rackCamp && allowBuildCuringFire && this._npcs) {
        for (let ci = 0; ci < this._npcs.length; ci++) {
          const o = this._npcs[ci];
          if (!o || o === this || !o.alive) continue;
          if ((o._actLockDomain === 'curing_wood' && world.tickCount < (o._actLockUntil || 0)) ||
              (o._taskCommitTag === 'curing_fire_build' && o.getActiveTaskCommit && o.getActiveTaskCommit(world))) {
            anotherBuildingCuringFire = true;
            break;
          }
        }
      }
      if (!rackCamp && allowBuildCuringFire && !anotherBuildingCuringFire) {
        // Light 1 communal outdoor curing campfire (cost: 2 wood) on open commons >= 4 tiles clear of Boarding Hall doors
        const ax = (world.boardingHalls && world.boardingHalls[0]) ? world.boardingHalls[0].doorX : this.x;
        const ay = (world.boardingHalls && world.boardingHalls[0]) ? world.boardingHalls[0].doorY + 5 : this.y;
        const isValidCuringFireSpot = (fx, fy) => {
          if (!world.inBounds(fx, fy)) return false;
          const ft = world.grid[fy][fx];
          if (!ft || ft.frontierLocked || ft.isIndoors || (world.roomGrid && world.roomGrid[fy * world.w + fx] > 0) || ft.onFire) return false;
          if (world.canPlaceOutdoorCampfireAt && !world.canPlaceOutdoorCampfireAt(fx, fy)) return false;
          if (ft.type !== T.GRASS && ft.type !== T.DIRT && ft.type !== T.ASH) return false;
          if (world.roadGrid && world.roadGrid[fy * world.w + fx] > 0) return false;
          if (world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(fx, fy, 4, 5)) return false;
          if (world.isTileInTavernZone && world.isTileInTavernZone(fx, fy, 2)) return false;
          if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(fx, fy, true)) return false;
          if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(fx, fy)) return false;
          if (world.lotEstateGrid && world.lotEstateGrid[fy * world.w + fx] > 0) return false;
          if (hasZonesRack && world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, fx, fy)) return false;
          for (let cdy = -4; cdy <= 4; cdy++) {
            for (let cdx = -4; cdx <= 4; cdx++) {
              const nx = fx + cdx, ny = fy + cdy;
              if (!world.inBounds(nx, ny)) continue;
              const nIdx = ny * world.w + nx;
              const nt = world.grid[ny][nx];
              const ntp = nt.type;
              const cDist = Math.max(Math.abs(cdx), Math.abs(cdy));
              if (ntp === T.CAMPFIRE && !nt.isIndoors && nt.fuel > 0) {
                return false;
              }
              if (cDist <= 3 && (ntp === T.WOOD_WALL || ntp === T.HARDWOOD_WALL || Sim.isAnyDoorTile(ntp) || (world.roomGrid && world.roomGrid[nIdx] > 0))) {
                return false;
              }
              if (cDist <= 2 && (Sim.isWallTile(ntp) || ntp === T.TREE)) {
                return false;
              }
              if (cDist <= 1 && (ntp === T.WOOD_CRATE || ntp === T.DRYING_RACK || ntp === T.STONE_GRANARY)) {
                for (let sdy = -1; sdy <= 1; sdy++) {
                  for (let sdx = -1; sdx <= 1; sdx++) {
                    const snx = nx + sdx, sny = ny + sdy;
                    if (!world.inBounds(snx, sny)) continue;
                    const sntp = world.grid[sny][snx].type;
                    if (sntp === T.WOOD_WALL || sntp === T.HARDWOOD_WALL || Sim.isAnyDoorTile(sntp)) {
                      return false;
                    }
                  }
                }
              }
            }
          }
          return true;
        };
        let fireSpot = null;
        if (hasZonesRack) {
          // v2.8.3c: Tier 1 = Craft (3) full-map scan, Tier 2 = Unzoned (0) full-map scan, Tier 3 = local fallback
          let bestCX = -1, bestCY = -1, bestCD = Infinity;
          let bestUX = -1, bestUY = -1, bestUD = Infinity;
          const zg = world.zoneGrid;
          const ubF = world.unlockedBounds || { minX: 2, minY: 2, maxX: world.w - 2, maxY: world.h - 2 };
          const fyMin = Math.max(2, ubF.minY | 0);
          const fyMax = Math.min(world.h - 2, ubF.maxY | 0);
          const fxMin = Math.max(2, ubF.minX | 0);
          const fxMax = Math.min(world.w - 2, ubF.maxX | 0);
          for (let fy = fyMin; fy < fyMax; fy++) {
            const rOff = fy * world.w;
            for (let fx = fxMin; fx < fxMax; fx++) {
              const zv = zg[rOff + fx];
              if (zv === 3) {
                const d = Math.abs(fx - ax) + Math.abs(fy - ay);
                if (d < bestCD && isValidCuringFireSpot(fx, fy)) {
                  bestCD = d; bestCX = fx; bestCY = fy;
                }
              } else if (zv === 0 && bestCX < 0) {
                const d = Math.abs(fx - ax) + Math.abs(fy - ay);
                if (d < bestUD && isValidCuringFireSpot(fx, fy)) {
                  bestUD = d; bestUX = fx; bestUY = fy;
                }
              }
            }
          }
          if (bestCX >= 0) fireSpot = { x: bestCX, y: bestCY };
          else if (bestUX >= 0) fireSpot = { x: bestUX, y: bestUY };
        }
        if (!fireSpot) {
          for (let r = 0; r <= 12 && !fireSpot; r++) {
            for (let dy = -r; dy <= r && !fireSpot; dy++) {
              for (let dx = -r; dx <= r && !fireSpot; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                const fx = ax + dx, fy = ay + dy;
                if (isValidCuringFireSpot(fx, fy)) fireSpot = { x: fx, y: fy };
              }
            }
          }
        }
        if (fireSpot) {
          if ((this.inventory.wood || 0) < 2) {
            if (this.seekAndHarvest(world, T.TREE, 'Gathering wood for curing fire', log, false)) {
              this.setActivityLock('curing_wood', world.tickCount + 95, this._targetX, this._targetY, 'Gathering wood for curing fire');
              return true;
            }
            return false;
          }
          if ((Math.abs(fireSpot.x - this.x) + Math.abs(fireSpot.y - this.y)) <= 1) {
            this.inventory.wood -= 2;
            if (this.memory.fireFear >= 0.35) {
              this.clearGrassRing(world, fireSpot.x, fireSpot.y, 1);
            }
            world.setTile(fireSpot.x, fireSpot.y, T.CAMPFIRE, null, this);
            world.grid[fireSpot.y][fireSpot.x].fuel = 220;
            world.grid[fireSpot.y][fireSpot.x].temp = 360;
            this.clearActivityLock('curing_wood');
            if (this.clearTaskCommit) this.clearTaskCommit('curing_fire_build');
            this.action = 'Built communal curing fire';
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          }
          if (this.moveAdjacentTo(world, fireSpot.x, fireSpot.y)) {
            this.setActivityLock('curing_wood', world.tickCount + 75, fireSpot.x, fireSpot.y, 'Heading to build curing fire');
            if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'curing_fire_build', 40);
            this.action = 'Heading to build curing fire';
            return true;
          }
        }
      }
      if (!rackCamp) rackCamp = camp;
      let rackCount = 0;
      let allRacksBusy = true;
      let localRawBerries = 0;
      const stores = world._storageTiles || [];
      for (let i = 0; i < stores.length; i++) {
        const sx = stores[i].x;
        const sy = stores[i].y;
        const dxC = Math.abs(sx - rackCamp.x);
        const dyC = Math.abs(sy - rackCamp.y);
        if (dxC > 10 || dyC > 10) continue;
        if (!world.inBounds(sx, sy)) continue;
        const t = world.grid[sy][sx];
        if (!t.storage || t.onFire) continue;
        if (!this.isFriendlyStorage(world, t, sx, sy)) continue;
        localRawBerries += t.storage.berries;
        if (t.type === T.DRYING_RACK && !t.isIndoors && Math.max(dxC, dyC) <= 4) {
          rackCount++;
          if ((t.storage.berries + t.storage.rations) < 10) {
            allRacksBusy = false;
          }
        }
      }

      const totalRawStored = (world.stats ? ((world.stats.storedBerries || 0) + (world.stats.storedRawMeat || 0) + (world.stats.storedRawFish || 0)) : localRawBerries);
      const maxLocalRacks = totalRawStored > 100 ? 5 : 3;
      const needEarlyCommunalRack = world.day >= 2 && rackCount < 2 &&
        (localRawBerries >= 4 || (this.inventory.berries || 0) >= 3 || (world.stats && world.stats.lifetimeRotted > 0));
      const rackCapInfo = world.getDryingRackCapInfo ? world.getDryingRackCapInfo(this._npcs, this.id) : null;
      const underRackCap = !rackCapInfo || !rackCapInfo.atCap;
      if (underRackCap && (rackCount === 0 || needEarlyCommunalRack || (rackCount < maxLocalRacks && (allRacksBusy || totalRawStored > 100) && (localRawBerries > 10 || totalRawStored > 100)))) {
        const activeRackBuilders = this.countConcurrentStructureBuilders(world, this._npcs, T.DRYING_RACK.name, rackCamp.x, rackCamp.y);
        const maxRackBuilders = (rackCount === 0 && localRawBerries >= 22) ? 2 : 1;
        if (activeRackBuilders < maxRackBuilders) {
          return this.tryBuildStorageStructure(world, rackCamp, T.DRYING_RACK, 2, 'wood', 1, log);
        }
      }
    }

    // Tavernkeep with active Mead Hall handles hall upkeep & racks instead of spamming outdoor granaries/crates
    if (isTavernkeepWithHall) return false;

    // Never anchor communal outdoor granaries/crates onto the Civic Mead Hall's hearth
    let storeCamp = camp;
    if (world.isInsideTavern && world.isInsideTavern(camp.x, camp.y)) {
      storeCamp = this.findNearestReachableTile(world, T.HEARTH, campSearchRad, (t, hx, hy) => (t.fuel > 0 || t.temp >= 20) && !world.isInsideTavern(hx, hy)) ||
                  this.findNearestReachableTile(world, T.CAMPFIRE, campSearchRad, (t) => !t.isIndoors);
      if (!storeCamp) return false;
    }

    // Invention 2: COOL STONE GRANARY (Utilization >= 75%, neighborhood & village caps, max 1 concurrent builder)
    if (this.memory.spoilAwareness >= 0.50 && this.wantsStone()) {
      const gNeed = this.evaluateCommunalStorageNeed(world, storeCamp.x, storeCamp.y, T.STONE_GRANARY);
      if (gNeed.allowed && this.countConcurrentStructureBuilders(world, this._npcs, T.STONE_GRANARY.name, storeCamp.x, storeCamp.y) < 1) {
        return this.tryBuildStorageStructure(world, storeCamp, T.STONE_GRANARY, 3, 'stone', 4, log);
      }
    }

    // Baseline Naive Storage: WOOD CRATE (Utilization >= 75%, neighborhood & village caps, max 1 concurrent builder)
    if (this.dna.industriousness > 0.45 || this.inventory.berries > 3) {
      const cNeed = this.evaluateCommunalStorageNeed(world, storeCamp.x, storeCamp.y, T.WOOD_CRATE);
      if (cNeed.allowed && this.countConcurrentStructureBuilders(world, this._npcs, T.WOOD_CRATE.name, storeCamp.x, storeCamp.y) < 1) {
        return this.tryBuildStorageStructure(world, storeCamp, T.WOOD_CRATE, 2, 'wood', 3, log);
      }
    }

    return false;
  },

  countConcurrentStructureBuilders(world, npcs, structName, campX, campY) {
    if (!npcs || !structName) return 0;
    let count = 0;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || !o.alive || o.isExiled || o.isCondemned) continue;
      if (Math.abs(o.x - campX) + Math.abs(o.y - campY) > 26) continue;
      const committed = o._errandDomain === 'camp_storage' && o._errandStruct === structName && world.tickCount < o._errandUntil;
      const activeAct = o.action && o.action.indexOf(structName) !== -1;
      if (committed || activeAct) count++;
    }
    return count;
  },

  isSpotClaimedByOtherBuilder(world, npcs, tx, ty) {
    if (!npcs) return false;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || !o.alive) continue;
      if (o._errandSpotX === tx && o._errandSpotY === ty && world.tickCount < o._errandUntil) return true;
    }
    return false;
  },

  evaluateCommunalStorageNeed(world, campX, campY, structType) {
    const T = Sim.CONFIG.TILES;
    let villageOutdoorGranaries = 0;
    let villageOutdoorCrates = 0;
    let localOutdoorCount = 0;
    let localOutdoorGranaries = 0;
    let localOutdoorCrates = 0;
    let localUsed = 0;
    let localCap = 0;
    let localNearlyEmpty = 0;
    let hasUpgradeableCrate = false;

    const stores = world._storageTiles || [];
    for (let si = 0; si < stores.length; si++) {
      const x = stores[si].x;
      const y = stores[si].y;
      if (!world.inBounds(x, y)) continue;
      const t = world.grid[y][x];
      if (!t || t.isIndoors || t.onFire) continue;
      const isGran = t.type === T.STONE_GRANARY;
      const isCrate = t.type === T.WOOD_CRATE;
      if (!isGran && !isCrate) continue;
      if (isGran) villageOutdoorGranaries++;
      else villageOutdoorCrates++;

      if (!this.isFriendlyStorage(world, t, x, y)) continue;
      const dCamp = Math.max(Math.abs(x - campX), Math.abs(y - campY));
      const dSelf = Math.max(Math.abs(x - this.x), Math.abs(y - this.y));
      if (dCamp > 18 && dSelf > 18) continue;

      const cap = t.type.cap || 30;
      const used = t.storage ? world.getStorageUsed(t.storage) : 0;
      localOutdoorCount++;
      if (isGran) localOutdoorGranaries++;
      else {
        localOutdoorCrates++;
        hasUpgradeableCrate = true;
      }
      localUsed += used;
      localCap += cap;
      if (cap > 0 && (used / cap) < 0.35) localNearlyEmpty++;
    }

    let livingPop = 0;
    const roster = this._npcs || world.npcs;
    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (o && o.alive && !o.isOffMap) livingPop++;
      }
    }
    if (livingPop <= 0) livingPop = 10;

    const maxVillageGranaries = Math.max(2, Math.min(6, Math.ceil(livingPop / 6)));
    const maxVillageOutdoorStores = Math.max(3, Math.min(8, Math.ceil(livingPop / 5)));
    const localUtil = localCap > 0 ? (localUsed / localCap) : 0;
    const totalVillageStores = villageOutdoorGranaries + villageOutdoorCrates;

    // v2.9.0 / v2.9.6g: Suppress small granary/crate clutter once a Tier 2 Storehouse or Craft Grain Silo exists unless >= 85% / 80% full
    const hasStorehouse = Boolean(world.countIndustrialWorkshops && world.countIndustrialWorkshops('storehouse') > 0);
    const hasGrainSilo = Boolean(structType === T.STONE_GRANARY && world.countIndustrialWorkshops && world.countIndustrialWorkshops('grain_silo') > 0);
    if (hasGrainSilo && world.getFacilityFillRatio) {
      const gsFill = world.getFacilityFillRatio('grain_silo');
      if (gsFill < 0.80 && localUtil < 0.90) {
        return {
          allowed: false,
          preferUpgradeCrate: false,
          suppressedByGrainSilo: true,
          villageOutdoorGranaries,
          villageOutdoorCrates,
          maxVillageGranaries,
          maxVillageOutdoorStores,
          localOutdoorGranaries,
          localOutdoorCrates,
          localUtil
        };
      }
    }
    if (hasStorehouse && (structType === T.STONE_GRANARY || structType === T.WOOD_CRATE)) {
      let shUsed = 0;
      let shCap = 0;
      for (let si = 0; si < stores.length; si++) {
        const sx = stores[si].x;
        const sy = stores[si].y;
        if (!world.inBounds(sx, sy)) continue;
        const t = world.grid[sy][sx];
        if (!t || t.type !== T.STOREHOUSE || t.onFire || !t.storage) continue;
        shCap += t.type.cap || 220;
        shUsed += world.getStorageUsed ? world.getStorageUsed(t.storage) : 0;
      }
      const shUtil = shCap > 0 ? (shUsed / shCap) : 0;
      if (shUtil < 0.85 && localUtil < 0.90) {
        return {
          allowed: false,
          preferUpgradeCrate: false,
          suppressedByStorehouse: true,
          villageOutdoorGranaries,
          villageOutdoorCrates,
          maxVillageGranaries,
          maxVillageOutdoorStores,
          localOutdoorGranaries,
          localOutdoorCrates,
          localUtil
        };
      }
    }

    let allowed = false;
    let preferUpgradeCrate = false;

    if (structType === T.STONE_GRANARY) {
      if (villageOutdoorGranaries < maxVillageGranaries) {
        if (localOutdoorGranaries === 0) {
          if (localOutdoorCount === 0) {
            allowed = totalVillageStores < maxVillageOutdoorStores;
          } else if (hasUpgradeableCrate) {
            allowed = true;
            preferUpgradeCrate = true;
          } else {
            allowed = localNearlyEmpty === 0 && localUtil >= 0.75 && totalVillageStores < maxVillageOutdoorStores;
          }
        } else if (localOutdoorGranaries < 2) {
          allowed = localNearlyEmpty === 0 && localUtil >= 0.75 && totalVillageStores < maxVillageOutdoorStores;
        }
      }
    } else if (structType === T.WOOD_CRATE) {
      if (totalVillageStores < maxVillageOutdoorStores) {
        if (localOutdoorCount === 0) {
          allowed = true;
        } else if (localOutdoorCount < 2) {
          allowed = localNearlyEmpty === 0 && localUtil >= 0.75;
        }
      }
    }

    return {
      allowed,
      preferUpgradeCrate,
      villageOutdoorGranaries,
      villageOutdoorCrates,
      maxVillageGranaries,
      maxVillageOutdoorStores,
      localOutdoorGranaries,
      localOutdoorCrates,
      localUtil
    };
  },

  canPlaceOutdoorCommunalStorageAt(world, tx, ty, structType, skipBfs = false, npcs = null) {
    if (!world.inBounds(tx, ty)) return false;
    const T = Sim.CONFIG.TILES;
    const tile = world.grid[ty][tx];
    if (!tile || tile.frontierLocked) return false;
    if (world.isPlayerPlacedPropTile && world.isPlayerPlacedPropTile(tile)) return false;
    if (world.roadGrid && world.roadGrid[ty * world.w + tx] > 0) return false;
    if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(tx, ty)) return false;
    if (world.isTileInCemeteryZone && world.isTileInCemeteryZone(tx, ty, true)) return false;
    if (world.isTileInGaolZone && world.isTileInGaolZone(tx, ty, 1)) return false;
    if (world.isTileInMootHallZone && world.isTileInMootHallZone(tx, ty, 1, true)) return false;
    if (world.ruinEstateGrid && world.ruinEstateGrid[ty * world.w + tx] > 0) return false;
    if (world.overlapsAnyPlannedProject && world.overlapsAnyPlannedProject(tx, ty, 1, 1, 0, null, npcs || this._npcs)) return false;

    if (structType === T.DRYING_RACK) {
      if (world.roomGrid && world.roomGrid[ty * world.w + tx] > 0) return false;
      if (world.isTileInTavernZone && world.isTileInTavernZone(tx, ty, 0)) return false;
      if (world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(tx, ty, 3, 4)) return false;
      for (let rdy = -2; rdy <= 2; rdy++) {
        for (let rdx = -2; rdx <= 2; rdx++) {
          const rnx = tx + rdx, rny = ty + rdy;
          if (!world.inBounds(rnx, rny)) continue;
          const rntp = world.grid[rny][rnx].type;
          if (Sim.isAnyDoorTile(rntp) || rntp === T.WOOD_WALL || rntp === T.HARDWOOD_WALL) return false;
          // Minimum 2-tile spacing between drying racks (reject distance < 2, i.e., |dx| <= 1 && |dy| <= 1)
          if (rntp === T.DRYING_RACK && Math.max(Math.abs(rdx), Math.abs(rdy)) < 2) return false;
        }
      }
      const roster = npcs || this._npcs || world._npcsRef || [];
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o === this || o.isExiled || o.isOffMap) continue;
        if (o._errandDomain === 'camp_storage' && o._errandStruct === T.DRYING_RACK.name &&
            world.tickCount < (o._errandUntil || 0) &&
            o._errandSpotX >= 0 && o._errandSpotY >= 0 &&
            Math.max(Math.abs(o._errandSpotX - tx), Math.abs(o._errandSpotY - ty)) < 2) {
          return false;
        }
      }
      return true;
    }

    if (world.isTileInTavernZone && world.isTileInTavernZone(tx, ty, 2)) return false;

    // No shoulder-to-shoulder granary/crate walls (8-neighbor spacing check)
    for (let ny = ty - 1; ny <= ty + 1; ny++) {
      for (let nx = tx - 1; nx <= tx + 1; nx++) {
        if (nx === tx && ny === ty) continue;
        if (!world.inBounds(nx, ny)) continue;
        const nt = world.grid[ny][nx];
        if (nt && (nt.type === T.STONE_GRANARY || nt.type === T.WOOD_CRATE)) {
          return false;
        }
      }
    }

    // Avoid wedging outdoor stores into narrow alleys or building corners (>= 2 orthogonal walls/water)
    let solidNeighbors = 0;
    for (let d = 0; d < 4; d++) {
      const nx = tx + DIRS_4[d][0];
      const ny = ty + DIRS_4[d][1];
      if (!world.inBounds(nx, ny)) {
        solidNeighbors++;
        continue;
      }
      const ntp = world.grid[ny][nx].type;
      if (Sim.isWallTile(ntp) || ntp === T.WATER) {
        solidNeighbors++;
      }
    }
    if (solidNeighbors >= 2) return false;

    if (!skipBfs && this.canReachTileBFS && !this.canReachTileBFS(world, tx, ty, 24)) return false;
    return true;
  },

  tryBuildStorageStructure(world, camp, structType, cost, matName, distFromFire, log) {
    if (this.isIntentBlocked(world, 'camp_storage') ||
        this.isActionBlocked(world, `Heading to build ${structType.name}`) ||
        this.isActionBlocked(world, `Gathering ${matName} for ${structType.name}`)) {
      return false;
    }
    const T = Sim.CONFIG.TILES;
    if (structType === T.DRYING_RACK && world.getDryingRackCapInfo) {
      const capInfo = world.getDryingRackCapInfo(this._npcs, this.id);
      if (capInfo && capInfo.atCap) {
        if (this._errandDomain === 'camp_storage' && this._errandStruct === T.DRYING_RACK.name) {
          this.clearWorkErrand('camp_storage');
        }
        return false;
      }
    }
    const hasZones = Boolean(world._zonedTileCount > 0 && world.zoneGrid && world.scoreFootprintForZone);
    const craftCnt = hasZones
      ? (world._zoneCounts ? world._zoneCounts.craft : (world.getZoneCounts ? world.getZoneCounts().craft : 0))
      : 0;

    // Reuse our locked spot if still valid so builders don't hop spots every tick!
    let spot = null;
    if (this._errandDomain === 'camp_storage' && this._errandStruct === structType.name &&
        world.tickCount < this._errandUntil && world.inBounds(this._errandSpotX, this._errandSpotY)) {
      const prevT = world.grid[this._errandSpotY][this._errandSpotX];
      const upgradingCrate = structType === T.STONE_GRANARY && prevT.type === T.WOOD_CRATE;
      const isRackIndoor = structType === T.DRYING_RACK && (prevT.isIndoors || (world.roomGrid && world.roomGrid[this._errandSpotY * world.w + this._errandSpotX] > 0));
      let reuseZoneOk = true;
      if (hasZones && !prevT.isIndoors) {
        const rz = world.zoneGrid[this._errandSpotY * world.w + this._errandSpotX];
        if (rz === 1 || rz === 2 || rz === 4 || rz === 5 || (craftCnt > 0 && rz === 0)) reuseZoneOk = false;
      }
      const validReuse = reuseZoneOk && !isRackIndoor && (upgradingCrate ||
                         ((prevT.type === T.GRASS || prevT.type === T.DIRT || prevT.type === T.ASH) && !prevT.onFire));
      if (validReuse && (!prevT.isIndoors || prevT.type === T.WOOD_CRATE || this.canPlaceInteriorPropAt(world, this._errandSpotX, this._errandSpotY, false)) &&
          (prevT.isIndoors || !(world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(this._errandSpotX, this._errandSpotY, 1))) &&
          !(world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(this._errandSpotX, this._errandSpotY)) &&
          (prevT.isIndoors || upgradingCrate || this.canPlaceOutdoorCommunalStorageAt(world, this._errandSpotX, this._errandSpotY, structType, false, this._npcs)) &&
          !this.blocksAnyDoorway(world, this._errandSpotX, this._errandSpotY)) {
        spot = { x: this._errandSpotX, y: this._errandSpotY };
      }
    }

    // Stone Granary can directly upgrade an old moldy Wood Crate!
    if (!spot && structType === T.STONE_GRANARY) {
      spot = this.findHomeAnchoredStorage(world, (t, sx, sy) => {
        if (t.type !== T.WOOD_CRATE || !this.isFriendlyStorage(world, t, sx, sy) || this.isSpotClaimedByOtherBuilder(world, this._npcs, sx, sy)) return false;
        if (hasZones && !t.isIndoors && craftCnt > 0) {
          const cz = world.zoneGrid[sy * world.w + sx];
          if (cz === 1 || cz === 2 || cz === 4 || cz === 5) return false;
        }
        return true;
      }, 36);
    }

    if (!spot) {
      const campTile = world.grid[camp.y][camp.x];
      const campIsHearth = campTile.type === T.HEARTH;
      const campIsIndoorHearth = campIsHearth && campTile.isIndoors && campTile.roomId > 0;
      const isOkStorageTile = (tx, ty, skipBfs = false) => {
        if (!world.inBounds(tx, ty)) return false;
        if (tx === this.x && ty === this.y && this.inventory[matName] >= cost) return false;
        if (this.isSpotClaimedByOtherBuilder(world, this._npcs, tx, ty)) return false;
        const tile = world.grid[ty][tx];
        if (!tile || tile.frontierLocked) return false;
        // v2.9.6g: Communal storage builds strictly go outdoors / into the Craft zone (private home pantries belong to maintainAndFurnishHome)
        if (tile.isIndoors) return false;
        if (structType === T.DRYING_RACK) {
          if (world.roomGrid && world.roomGrid[ty * world.w + tx] > 0) return false;
          if (world.isTileInBoardingHallZone && world.isTileInBoardingHallZone(tx, ty, 3, 4)) return false;
        }
        if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(tx, ty, 1)) return false;
        if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(tx, ty)) return false;
        if (!this.canPlaceOutdoorCommunalStorageAt(world, tx, ty, structType, skipBfs, this._npcs)) return false;
        if (this.blocksAnyDoorway(world, tx, ty)) return false;
        const validGround = tile.type === T.GRASS || tile.type === T.DIRT || tile.type === T.ASH;
        return Boolean(validGround && !tile.onFire);
      };

      if (hasZones) {
        // v2.8.3c / v2.9.6g: Full-map zero-alloc 3-tier Craft zone scan (never dumps communal storage inside a home!):
        // Tier 1 = Craft (3), Tier 2 = strictly Unzoned (0), Tier 3 = last-resort fallback.
        if (!spot) {
          let bestCraftX = -1, bestCraftY = -1, bestCraftScore = Infinity;
          let bestUnzX = -1, bestUnzY = -1, bestUnzD = Infinity;
          let bestFbX = -1, bestFbY = -1, bestFbD = Infinity;
          const zg = world.zoneGrid;
          const isRack = structType === T.DRYING_RACK;
          const ubS = world.unlockedBounds || { minX: 1, minY: 1, maxX: world.w - 1, maxY: world.h - 1 };
          const tyMin = Math.max(1, ubS.minY | 0);
          const tyMax = Math.min(world.h - 1, ubS.maxY | 0);
          const txMin = Math.max(1, ubS.minX | 0);
          const txMax = Math.min(world.w - 1, ubS.maxX | 0);
          for (let ty = tyMin; ty < tyMax; ty++) {
            const rOff = ty * world.w;
            for (let tx = txMin; tx < txMax; tx++) {
              const tile = world.grid[ty][tx];
              if (!tile || tile.frontierLocked || tile.onFire || tile.isIndoors) continue;
              const zVal = zg[rOff + tx];
              if (zVal === 3) {
                const tp = tile.type;
                if (tp !== T.GRASS && tp !== T.DIRT && tp !== T.ASH) continue;
                let score = Math.abs(tx - camp.x) + Math.abs(ty - camp.y);
                if (isRack) {
                  let nearCraftFire = false;
                  for (let fy = Math.max(1, ty - 2); fy <= Math.min(world.h - 2, ty + 2) && !nearCraftFire; fy++) {
                    const fOff = fy * world.w;
                    for (let fx = Math.max(1, tx - 2); fx <= Math.min(world.w - 2, tx + 2); fx++) {
                      const ft = world.grid[fy][fx];
                      if (ft && ft.type === T.CAMPFIRE && !ft.isIndoors && ft.fuel > 0 && zg[fOff + fx] === 3) {
                        nearCraftFire = true;
                        break;
                      }
                    }
                  }
                  if (nearCraftFire) score -= 1000;
                }
                if (score >= bestCraftScore) continue;
                if (world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, tx, ty)) continue;
                if (isOkStorageTile(tx, ty, true)) {
                  bestCraftScore = score;
                  bestCraftX = tx; bestCraftY = ty;
                }
              } else if (zVal === 0 && bestCraftX < 0) {
                const tp = tile.type;
                if (tp !== T.GRASS && tp !== T.DIRT && tp !== T.ASH) continue;
                const d = Math.abs(tx - camp.x) + Math.abs(ty - camp.y);
                if (d >= bestUnzD) continue;
                if (world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, tx, ty)) continue;
                if (isOkStorageTile(tx, ty, true)) {
                  bestUnzD = d;
                  bestUnzX = tx; bestUnzY = ty;
                }
              } else if (bestCraftX < 0 && bestUnzX < 0) {
                const tp = tile.type;
                if (tp !== T.GRASS && tp !== T.DIRT && tp !== T.ASH) continue;
                const d = Math.abs(tx - camp.x) + Math.abs(ty - camp.y);
                if (d >= bestFbD) continue;
                if (world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, tx, ty)) continue;
                if (isOkStorageTile(tx, ty, true)) {
                  bestFbD = d;
                  bestFbX = tx; bestFbY = ty;
                }
              }
            }
          }
          if (bestCraftX >= 0) spot = { x: bestCraftX, y: bestCraftY };
          else if (bestUnzX >= 0) spot = { x: bestUnzX, y: bestUnzY };
          else if (bestFbX >= 0) spot = { x: bestFbX, y: bestFbY };
        }
      } else {
        const radii = structType === T.DRYING_RACK ? (campIsIndoorHearth ? [4, 5, 6] : [1, 2]) : [distFromFire, 2];
        for (let ri = 0; ri < radii.length && !spot; ri++) {
          const rad = radii[ri];
          for (let dy = -rad; dy <= rad && !spot; dy++) {
            for (let dx = -rad; dx <= rad && !spot; dx++) {
              const r = Math.max(Math.abs(dx), Math.abs(dy));
              if (r !== rad) continue;
              const tx = camp.x + dx;
              const ty = camp.y + dy;
              if (isOkStorageTile(tx, ty)) {
                spot = { x: tx, y: ty };
              }
            }
          }
        }
      }
    }

    if (!spot) {
      this.clearWorkErrand('camp_storage');
      return false;
    }

    this._errandCampX = camp.x;
    this._errandCampY = camp.y;
    this.commitWorkErrand(world, 'camp_storage', 90, structType.name, spot.x, spot.y);

    // Make room in hands if pockets are stuffed with berries so we can haul building materials!
    if (this.inventory[matName] < cost) {
      if (this.freeCarrySpace() < cost && this.inventory.berries > 2) {
        this.inventory.berries = 2;
      }
      if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, matName, cost - (this.inventory[matName] || 0), 24)) {
        return true;
      }
      const nodeType = matName === 'stone' ? T.STONE_NODE : T.TREE;
      if (this.seekAndHarvest(world, nodeType, `Gathering ${matName} for ${structType.name}`, log, false)) {
        return true;
      }
      this.clearWorkErrand('camp_storage');
      return false;
    }

    const d = Math.abs(spot.x - this.x) + Math.abs(spot.y - this.y);
    if (d <= 1) {
      const spotTile = world.grid[spot.y][spot.x];
      const oldStorage = spotTile.storage;
      if (!oldStorage && spotTile.isIndoors && !this.canPlaceInteriorPropAt(world, spot.x, spot.y, false)) {
        this.blacklistTarget(world, spot.x, spot.y, 150);
        this.clearWorkErrand('camp_storage');
        return false;
      }
      // v2.9.5 / v2.9.6g: Enforce unified per-estate indoor storage cap (WOOD_CRATE + STONE_GRANARY <= 2, reject if any empty indoor store exists)
      if (!oldStorage && (structType === T.WOOD_CRATE || structType === T.STONE_GRANARY)) {
        const sIdx = spot.y * world.w + spot.x;
        let eid = (world.structureEstateGrid && world.structureEstateGrid[sIdx]) || 0;
        if (!eid && spotTile.roomId > 0 && world.getEstateIdForRoom) eid = world.getEstateIdForRoom(spotTile.roomId) || 0;
        if (eid > 0) {
          const estObj = world.getEstateById ? world.getEstateById(eid) : null;
          let storeCnt = 0;
          let emptyStoreCnt = 0;
          if (estObj && estObj.roomIds && world.getRoomById) {
            for (let ri = 0; ri < estObj.roomIds.length; ri++) {
              const rm = world.getRoomById(estObj.roomIds[ri]);
              if (!rm) continue;
              for (let ry = rm.minY; ry <= rm.maxY; ry++) {
                const row = world.grid[ry];
                if (!row) continue;
                for (let rx = rm.minX; rx <= rm.maxX; rx++) {
                  const rt = row[rx];
                  if (rt && (rt.type === T.WOOD_CRATE || rt.type === T.STONE_GRANARY)) {
                    storeCnt++;
                    if (rt.storage && (world.getStorageUsed ? world.getStorageUsed(rt.storage) : 0) <= 0) emptyStoreCnt++;
                  }
                }
              }
            }
          }
          if (storeCnt >= 2 || emptyStoreCnt > 0) {
            this.blacklistTarget(world, spot.x, spot.y, 240);
            this.clearWorkErrand('camp_storage');
            return false;
          }
        }
      }
      world.setTile(spot.x, spot.y, structType, oldStorage, this);
      const newStore = world.grid[spot.y][spot.x].storage;
      if (newStore) {
        newStore.ownerId = this.id;
        newStore.campX = camp.x;
        newStore.campY = camp.y;
        if (spotTile.isIndoors && world.roomGrid && world.roomGrid[spot.y * world.w + spot.x] > 0) {
          const sEst = world.getEstateIdForRoom ? world.getEstateIdForRoom(world.roomGrid[spot.y * world.w + spot.x]) : 0;
          if (sEst > 0 && sEst !== world.gaolEstateId && sEst !== world.tavernEstateId && sEst !== world.mootEstateId) {
            newStore.isEstateLarder = true;
            newStore.estateId = sEst;
          }
        }
      }
      this.homeX = camp.x;
      this.homeY = camp.y;
      this.inventory[matName] -= cost;
      this.clearWorkErrand('camp_storage');
      this.action = `Built ${structType.name}!`;

      if (structType === T.WOOD_CRATE && !this.milestones.crate) {
        this.milestones.crate = true;
        this.say(Sim.pickBark(SURV_BARKS_CRATE, this, world, 2), 'eureka', true);
        log(`${this.name} built a wooden storage crate near camp (${spot.x},${spot.y}).`, 'build', { pos: [spot.x, spot.y], npcId: this.id });
      } else if (structType === T.DRYING_RACK && !this.milestones.dryingRack) {
        this.milestones.dryingRack = true;
        this.say('Fire warmth should dry berries on this rack!', 'eureka', true);
        log(`${this.name} invented a Drying Rack at (${spot.x},${spot.y}) to smoke & preserve berries!`, 'build', { pos: [spot.x, spot.y], npcId: this.id });
      } else if (structType === T.STONE_GRANARY && !this.milestones.granary) {
        this.milestones.granary = true;
        this.say('Cool, dry stone granary—food will keep for weeks!', 'eureka', true);
        log(`${this.name} constructed a cool, fireproof Stone Granary at (${spot.x},${spot.y})!`, 'build', { pos: [spot.x, spot.y], npcId: this.id });
      }

      this._didStationaryWork = true;
      this.moveCooldown = 5;
      return true;
    }

    if (!this.moveAdjacentTo(world, spot.x, spot.y)) {
      this.blacklistTarget(world, spot.x, spot.y, 150);
      this.clearWorkErrand('camp_storage');
      return false;
    }
    this._activeIntentTag = 'camp_storage';
    this.action = `Heading to build ${structType.name}`;
    return true;
  },

  countCampFoodAndDeduct(world, cx, cy, deductAmount) {
    let total = 0;
    const minY = Math.max(0, cy - 12);
    const maxY = Math.min(world.h - 1, cy + 12);
    const minX = Math.max(0, cx - 12);
    const maxX = Math.min(world.w - 1, cx + 12);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const t = world.grid[y][x];
        if (t.storage && !t.onFire && this.isFriendlyStorage(world, t, x, y)) {
          total += Sim.NPCHelpers.countEdibleFood(t.storage);
        }
      }
    }

    if (deductAmount > 0 && total > 0) {
      let rem = Math.min(deductAmount, total);
      for (let y = minY; y <= maxY && rem > 0; y++) {
        for (let x = minX; x <= maxX && rem > 0; x++) {
          const t = world.grid[y][x];
          if (t.storage && !t.onFire && this.isFriendlyStorage(world, t, x, y)) {
            const st = t.storage;
            const takeB = Math.min(rem, st.berries || 0);
            st.berries -= takeB;
            rem -= takeB;
            if (rem > 0 && (st.rations || 0) > 0) {
              const takeR = Math.min(rem, st.rations);
              st.rations -= takeR;
              rem -= takeR;
            }
            if (rem > 0 && (st.grain || 0) > 0) {
              const takeG = Math.min(rem, st.grain);
              st.grain -= takeG;
              rem -= takeG;
            }
            if (rem > 0 && (st.smokedMeat || 0) > 0) {
              const takeM = Math.min(rem, st.smokedMeat);
              st.smokedMeat -= takeM;
              rem -= takeM;
            }
          }
        }
      }
    }
    return total;
  },

  tryCraftTool(world, log) {
    const T = Sim.CONFIG.TILES;
    const isWaterRichForRod = Sim.isWaterRichMap ? Sim.isWaterRichMap(world) : ((world && world._waterTileCount || 0) >= 260);
    if (this.calling === 'Hunter' && this.tool === 'none' && isWaterRichForRod &&
        (this.hasTrait('pacifist') || (this.inventory.stone || 0) < 2 || (this.id % 2 === 0))) {
      if (this.inventory.wood >= 2) {
        this.inventory.wood -= 2;
        this.tool = 'fishing_rod';
        this._craftingToolGoal = false;
        this._didStationaryWork = true;
        this.action = 'Crafted a Fishing Rod!';
        this.addJournal(world, 'Crafted a timber fishing rod');
        this.say('Rigged a stout fishing rod!', 'eureka', true);
        if (log) log(`${this.name} crafted a Fishing Rod for faster shore & pier catches!`, 'build', { pos: [this.x, this.y], npcId: this.id });
        this.moveCooldown = 4;
        return true;
      }
      if (this.freeCarrySpace() >= 1 && !this.homeProject && !this.bridgeTarget) {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 2 - (this.inventory.wood || 0), 22)) return true;
        if (this.seekAndHarvest(world, T.TREE, 'Cutting pole for fishing rod', log, true, 20)) return true;
      }
    }
    if (this.hasTrait('pacifist')) return false;
    const armsEarly = this.calling === 'Watchman' || this.calling === 'Hunter' || this.hasTrait('paranoid') || this.hasTrait('brawler') ||
                      this.hasTrait('bloodthirsty') || this.hasTrait('vengeful');
    const wantsAxe = armsEarly || this.calling === 'Mason' || this.hasTrait('master_mason') ||
                     this.dna.industriousness > 0.50 || this.wantsStone() || this.dna.aggression > 0.60;
    const wantsClub = this.tool === 'none' && (armsEarly || this.dna.aggression > 0.45 || this.dna.industriousness > 0.52 || this.hasEnemies());

    const curRank = (Sim.CONFIG.TOOLS[this.tool] && Sim.CONFIG.TOOLS[this.tool].rank) || 0;
    if (wantsAxe && curRank < 2) {
      if (this.inventory.wood >= 1 && this.inventory.stone >= 2) {
        this.inventory.wood -= 1;
        this.inventory.stone -= 2;
        this.tool = 'stone_axe';
        this._craftingToolGoal = false;
        this._didStationaryWork = true;
        this.action = 'Crafted a Stone Axe!';
        this.addJournal(world, 'Crafted a sharp stone axe');
        this.say('Hafted a sharp stone axe!', 'eureka', true);
        log(`${this.name} crafted a Stone Axe for faster harvesting and defense!`, 'build', { pos: [this.x, this.y], npcId: this.id });
        this.moveCooldown = 4;
        return true;
      }
      const skipsQuarry = this.hasTrait('poacher') || this.hasTrait('slothful');
      const busyWithStructure = Boolean((this.homeProject || this.bridgeTarget) && !armsEarly);
      if (skipsQuarry || busyWithStructure || this.freeCarrySpace() <= 0) {
        this._craftingToolGoal = false;
      } else {
        if (!this._craftingToolGoal && (armsEarly || Math.random() < 0.24)) {
          this._craftingToolGoal = true;
        }
        if (this._craftingToolGoal) {
          if (this.inventory.wood < 1) {
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 20)) return true;
            if (this.seekAndHarvest(world, T.TREE, 'Cutting haft for stone axe', log, true, 16)) return true;
            this._craftingToolGoal = false;
          } else if (this.inventory.stone < 2) {
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'stone', 2 - this.inventory.stone, 20)) return true;
            if (this.seekAndHarvest(world, T.STONE_NODE, 'Knapping stone for axe head', log, true, 16)) return true;
            this._craftingToolGoal = false;
          }
        }
      }
    }

    if (wantsClub && this.tool === 'none') {
      if (this.inventory.wood >= 2) {
        this.inventory.wood -= 2;
        this.tool = 'wood_club';
        this._craftingToolGoal = false;
        this._didStationaryWork = true;
        this.action = 'Carved a Wood Club!';
        this.say('Carved a sturdy wooden club.', 'eureka', true);
        log(`${this.name} fashioned a Wooden Club.`, 'build', { pos: [this.x, this.y], npcId: this.id });
        this.moveCooldown = 4;
        return true;
      }
      if (armsEarly && this.freeCarrySpace() >= 2 && (this._craftingToolGoal || Math.random() < 0.45)) {
        this._craftingToolGoal = true;
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 2 - this.inventory.wood, 20)) return true;
        if (this.seekAndHarvest(world, T.TREE, 'Cutting timber for watch club', log, true, 16)) return true;
        this._craftingToolGoal = false;
      }
    }
    return false;
  },

  // v2.4.0a: Delegate to estate-wide connected heat (O(1) cached via _litRoomHearth / _litEstateHearth)
  roomHasActiveHeat(world, roomId) {
    if (!world || !roomId || roomId <= 0) return false;
    if (typeof world.roomHasActiveHeat === 'function') {
      return Boolean(world.roomHasActiveHeat(roomId));
    }
    if (world._litRoomHearth && roomId < world._litRoomHearth.length && world._litRoomHearth[roomId] > 0) {
      return true;
    }
    const rm = world.rooms && world.rooms[roomId - 1];
    if (!rm || !world.grid) return false;
    const T = Sim.CONFIG.TILES;
    for (let y = rm.minY; y <= rm.maxY; y++) {
      const row = world.grid[y];
      if (!row) continue;
      for (let x = rm.minX; x <= rm.maxX; x++) {
        const t = row[x];
        if (!t || !t.isIndoors || t.roomId !== roomId || t.onFire) continue;
        if ((t.type === T.HEARTH || t.type === T.CAMPFIRE) && t.fuel > 0) {
          return true;
        }
      }
    }
    return false;
  },

  findWarmIndoorRetreatTile(world, npcs) {
    if (!world) return null;
    const T = Sim.CONFIG.TILES;
    const myEst = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;

    if (this.homeRoomId > 0 && !this.onCd(Sim.CD.UNHEATED_HOME, world.tickCount)) {
      const ownSpot = this.findHomeTile(world, 'hearth') || this.findHomeTile(world, 'shelter');
      if (ownSpot && world.inBounds(ownSpot.x, ownSpot.y)) {
        const ownTile = world.grid[ownSpot.y][ownSpot.x];
        const ownRm = (ownTile && ownTile.roomId > 0) ? ownTile.roomId : this.homeRoomId;
        const ownLit = this.roomHasActiveHeat(world, ownRm);
        const canLightOwn = !ownLit && this.inventory.wood >= 1 && Boolean(
          this.findNearestReachableTile(world, T.HEARTH, 44, (t) => t.roomId === ownRm && !t.onFire && t.fuel < 110)
        );
        if ((ownLit || canLightOwn) && this.canReachTileBFS(world, ownSpot.x, ownSpot.y, 44)) {
          return ownSpot;
        }
      }
    }

    let bestSpot = null;
    let bestScore = -9999;
    if (world.rooms) {
      for (let i = 0; i < world.rooms.length; i++) {
        const rm = world.rooms[i];
        if (!rm || (world.isCustodyRoom ? world.isCustodyRoom(rm) : rm.isGaolRoom) || (rm.isBoardingHallRoom && !this.isCommonfolk)) continue;
        const estId = world.getEstateIdForRoom ? world.getEstateIdForRoom(rm.id) : 0;
        if (estId > 0 && myEst > 0 && world.areEstatesFeuding && world.areEstatesFeuding(myEst, estId)) continue;
        const res = estId > 0 && world.getEstateResidentsInfo ? world.getEstateResidentsInfo(estId, npcs) : null;
        const estObj = estId > 0 && world.getEstateById ? world.getEstateById(estId) : null;
        const isPublicHall = Boolean(estObj && (estObj.isTavern || estObj.isMootHall));
        if (!isPublicHall && res && !res.isAbandoned && res.leadOwnerId > 0 &&
            !(this.isBondedOrCourting && this.isBondedOrCourting(res.leadOwnerId)) &&
            this.getTrust(res.leadOwnerId) < 0.25) continue;
        const isLitRm = this.roomHasActiveHeat(world, rm.id);
        let pick = null;
        for (let y = rm.minY; y <= rm.maxY; y++) {
          for (let x = rm.minX; x <= rm.maxX; x++) {
            const t = world.grid[y][x];
            if (!t.isIndoors || t.roomId !== rm.id || Sim.isAnyDoorTile(t.type) || t.type === T.HEARTH) continue;
            if (!this.isPassableForPath(t)) continue;
            if (isLitRm || (this.warmth >= 35 && t.temp >= 14)) {
              pick = { x, y };
              break;
            }
          }
          if (pick) break;
        }
        if (!pick) continue;
        const d = Math.abs(pick.x - this.x) + Math.abs(pick.y - this.y);
        if (d > 40 || !this.canReachTileBFS(world, pick.x, pick.y, 40)) continue;
        const sc = (isLitRm ? 24 : 8) - d;
        if (sc > bestScore) {
          bestScore = sc;
          bestSpot = pick;
        }
      }
    }
    return bestSpot;
  },

  clearStaleWarmingAction() {
    if (this._wasWarmingAction || this._activeIntentTag === 'warming') {
      this._wasWarmingAction = false;
      if (this._activeIntentTag === 'warming') this._activeIntentTag = '';
      this.action = '';
    }
  },

  // v2.5.3: Zero-allocation walkable neighbor resolver for outdoor & indoor fires (never targets unwalkable fire tile itself)
  findWalkableFireNeighbor(world, fx, fy) {
    if (!world || !world.inBounds(fx, fy)) return null;
    const fireTile = world.grid[fy][fx];
    if (!fireTile || fireTile.onFire) return null;
    const isInd = Boolean(fireTile.isIndoors && (fireTile.roomId > 0 || (world.roomGrid && world.roomGrid[fy * world.w + fx] > 0)));
    if (isInd) {
      const st = this.findIndoorStandTileNear ? this.findIndoorStandTileNear(world, fx, fy) : null;
      if (st && !(st.x === fx && st.y === fy) && world.inBounds(st.x, st.y) && this.isPassableForPath(world.grid[st.y][st.x])) {
        return st;
      }
      return null;
    }
    let bestX = -1;
    let bestY = -1;
    let bestScore = Infinity;
    for (let pass = 0; pass < 2; pass++) {
      const dirs = pass === 0 ? DIRS_4 : DIRS_8;
      const len = pass === 0 ? 4 : 8;
      for (let i = pass === 0 ? 0 : 4; i < len; i++) {
        const nx = fx + dirs[i][0];
        const ny = fy + dirs[i][1];
        if (!world.inBounds(nx, ny) || (nx === fx && ny === fy)) continue;
        const nt = world.grid[ny][nx];
        if (!nt || nt.onFire || nt.temp >= 130) continue;
        if (!this.isPassableForPath(nt)) continue;
        if (this.isTargetBlacklisted(world, nx, ny)) continue;
        if (pass === 0 && nx === this.x && ny === this.y) return { x: nx, y: ny };
        const sc = Math.abs(nx - this.x) + Math.abs(ny - this.y) - (nt.temp >= 14 ? 0.5 : 0);
        if (sc < bestScore) {
          bestScore = sc;
          bestX = nx;
          bestY = ny;
        }
      }
      if (bestX >= 0) return { x: bestX, y: bestY };
    }
    return null;
  },

  // v2.2.1a: Filter out segregated Boarding Halls & locked private estates when searching for an existing fire
  canAccessFireTile(world, npcs, tile, fx = -1, fy = -1) {
    if (!world || !tile || tile.onFire) return false;
    if (!tile.isIndoors || tile.roomId <= 0) {
      return (fx >= 0 && fy >= 0) ? Boolean(this.findWalkableFireNeighbor(world, fx, fy)) : true;
    }
    if (this.isRoomBloodiedForMe && this.isRoomBloodiedForMe(world, tile.roomId)) return false;
    const rm = world.rooms && world.rooms[tile.roomId - 1];
    if (rm && (world.isCustodyRoom ? world.isCustodyRoom(rm) : rm.isGaolRoom) && !this.isImprisoned) return false;
    if (rm && rm.isBoardingHallRoom && !this.isCommonfolk) return false;
    if (this.isInMyEstate && this.isInMyEstate(world, tile.roomId)) {
      return (fx >= 0 && fy >= 0) ? Boolean(this.findWalkableFireNeighbor(world, fx, fy)) : true;
    }
    const estId = world.getEstateIdForRoom ? world.getEstateIdForRoom(tile.roomId) : 0;
    if (estId <= 0) {
      return (fx >= 0 && fy >= 0) ? Boolean(this.findWalkableFireNeighbor(world, fx, fy)) : true;
    }
    const estObj = world.getEstateById ? world.getEstateById(estId) : null;
    if (estObj && (estObj.isTavern || estObj.isMootHall)) {
      return (fx >= 0 && fy >= 0) ? Boolean(this.findWalkableFireNeighbor(world, fx, fy)) : true;
    }
    const myEst = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    if (myEst > 0 && world.areEstatesFeuding && world.areEstatesFeuding(myEst, estId)) return false;
    const res = world.getEstateResidentsInfo ? world.getEstateResidentsInfo(estId, npcs) : null;
    if (!res || res.isAbandoned) {
      return (fx >= 0 && fy >= 0) ? Boolean(this.findWalkableFireNeighbor(world, fx, fy)) : true;
    }
    if (res.leadOwnerId > 0 && ((this.isBondedOrCourting && this.isBondedOrCourting(res.leadOwnerId)) || this.getTrust(res.leadOwnerId) >= 0.25)) {
      return (fx >= 0 && fy >= 0) ? Boolean(this.findWalkableFireNeighbor(world, fx, fy)) : true;
    }
    if (npcs && res.residentIds && this.isBondedOrCourting) {
      for (let i = 0; i < res.residentIds.length; i++) {
        if (this.isBondedOrCourting(res.residentIds[i])) {
          return (fx >= 0 && fy >= 0) ? Boolean(this.findWalkableFireNeighbor(world, fx, fy)) : true;
        }
      }
    }
    return false;
  },

  // v2.2.1a: Atomically place & ignite a campfire at (fx, fy) and immediately lock warming hysteresis to warmth >= 72
  igniteCampfireAt(world, fx, fy, log, isAshPit = false) {
    const T = Sim.CONFIG.TILES;
    if (!world || !world.inBounds(fx, fy) || this.inventory.wood < 2) return false;
    if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(fx, fy)) return false;
    const ft = world.grid[fy][fx];
    if (!ft || ft.onFire || ft.type === T.CAMPFIRE || ft.type === T.HEARTH) return false;
    const validSurface = ft.type === T.GRASS || ft.type === T.DIRT || ft.type === T.ASH || (ft.isIndoors && ft.type.isFloor);
    if (!validSurface) return false;
    const wasIndoors = Boolean(ft.isIndoors);
    // v2.9.4 / v2.9.5: Unified outdoor campfire check (2-tile wood/door clearance, max 2 per 10x10 window, max 2 in Craft zone)
    if (!wasIndoors) {
      if (world.canPlaceOutdoorCampfireAt) {
        if (!world.canPlaceOutdoorCampfireAt(fx, fy)) return false;
      } else {
        for (let cdy = -2; cdy <= 2; cdy++) {
          const ny = fy + cdy;
          if (ny < 0 || ny >= world.h) continue;
          for (let cdx = -2; cdx <= 2; cdx++) {
            const nx = fx + cdx;
            if (nx < 0 || nx >= world.w) continue;
            const nt = world.grid[ny][nx];
            const ntp = nt && nt.type;
            if (!ntp) continue;
            if (ntp === T.WOOD_WALL || ntp === T.HARDWOOD_WALL || Sim.isAnyDoorTile(ntp) ||
                (world.roomGrid && world.roomGrid[ny * world.w + nx] > 0)) {
              return false;
            }
          }
        }
      }
    }
    if (!wasIndoors && this.memory.fireFear >= 0.35) {
      this.clearGrassRing(world, fx, fy, 1);
    }
    world.setTile(fx, fy, T.CAMPFIRE, null, this);
    if (this.homeRoomId === 0) {
      this.homeX = fx;
      this.homeY = fy;
    }
    this.inventory.wood -= 2;
    this._pendingFireX = -1;
    this._pendingFireY = -1;
    this._pendingFireKind = 0;
    this._warmingUp = true;
    this._warmingTarget = { kind: 'fire', x: fx, y: fy, fireX: fx, fireY: fy, roomId: ft.roomId || 0 };
    this._wasWarmingAction = true;
    this._activeIntentTag = 'warming';
    this._didStationaryWork = true;
    this.action = isAshPit
      ? 'Relit camp firepit'
      : (wasIndoors ? 'Lit open fire indoors!' : 'Lit a new campfire');
    if (isAshPit) {
      this.say('Relit the old camp firepit!', 'social', true);
    } else {
      this.say(wasIndoors ? 'Lighting a fire right inside to warm up!' : 'Got a fire going!', 'social', true);
      if (log) {
        log(
          wasIndoors
            ? `Naive ${this.name} lit an uncontained open campfire INSIDE an enclosed room at (${fx},${fy})!`
            : `${this.name} sparked a campfire at (${fx},${fy}).`,
          'build',
          { pos: [fx, fy], npcId: this.id }
        );
      }
    }
    this.moveCooldown = 3;
    return true;
  },

  // v3.5.1: Unified warmth-recovery exit target so freezing/corpse-carrying villagers warm thoroughly before heading back out
  getWarmupExitTarget(world) {
    if (this.carryingCorpse || (world && (world.weather === 'Snow' || world.ambientTemp < -4))) {
      return 84;
    }
    return 76;
  },

  // v1.3.1 + v2.2.1a + v3.5.1: Execute sticky _warmingTarget lock until warmth >= warmExit/fullWarm or heat source extinguishes/becomes unreachable
  stepLockedWarmingTarget(world, npcs, log) {
    const wt = this._warmingTarget;
    const warmExit = this.getWarmupExitTarget ? this.getWarmupExitTarget(world) : 76;
    const fullWarm = Math.max(warmExit, 78);
    if (!wt || this.warmth >= fullWarm || !world.inBounds(this.x, this.y)) {
      this._warmingTarget = null;
      if (this.warmth >= warmExit) this.warmingUpIndoors = false;
      if (this.warmth >= fullWarm) {
        this._warmingUp = false;
        this.clearStaleWarmingAction();
      }
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const cur = world.grid[this.y][this.x];

    if (wt.kind === 'home_hearth') {
      if (!world.inBounds(wt.fireX, wt.fireY)) {
        this._warmingTarget = null;
        return false;
      }
      const ht = world.grid[wt.fireY][wt.fireX];
      if (ht.type !== T.HEARTH || !ht.isIndoors || !this.isInMyEstate(world, ht.roomId) ||
          this.isRoomBloodiedForMe(world, ht.roomId) ||
          this.isTargetBlacklisted(world, wt.fireX, wt.fireY)) {
        this._warmingTarget = null;
        return false;
      }
      if (ht.fuel <= 0 && this.inventory.wood < 1) {
        this._warmingTarget = null;
        return false;
      }
      const insideHome = cur.isIndoors && !Sim.isAnyDoorTile(cur.type) && this.isInMyEstate(world, cur.roomId);
      const hd = Math.abs(wt.fireX - this.x) + Math.abs(wt.fireY - this.y);
      const needsStoke = ht.fuel < 110 && this.inventory.wood >= 1;
      if ((hd <= 1 && insideHome) || (insideHome && !needsStoke && ht.fuel > 0)) {
        this._wasWarmingAction = false;
        if (hd <= 1 && needsStoke) {
          this.inventory.wood--;
          ht.fuel += 145;
          ht.temp = 240;
          if (this.warmth < warmExit) this.warmingUpIndoors = true;
          this.action = 'Lighting home stone hearth';
          this.say('Warming our cabin by the stone hearth!', 'social');
        } else {
          if (this.warmth < warmExit) this.warmingUpIndoors = true;
          this.action = 'Warming inside by home hearth';
          if (this.calling === 'Drifter') this.extendCd(Sim.CD.DRIFT, world.tickCount + 140);
          if (this.isLawKeeper && this.isLawKeeper(world) && this.psyche < 82) {
            this.adjustPsyche(0.15, 'hearth_rest');
          }
          this.gossipNearFire(npcs, log);
          if (this.applySharedHearthSynergy) this.applySharedHearthSynergy(world, npcs);
        }
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      const warmSpot = this.findHomeTile(world, 'hearth') || (wt.x >= 0 && wt.y >= 0 ? { x: wt.x, y: wt.y } : null);
      const standHome = (!insideHome && this.findIndoorStandTileNear)
        ? this.findIndoorStandTileNear(world, wt.fireX, wt.fireY)
        : null;
      const movedHome = (!insideHome && standHome)
        ? this.moveToward(world, standHome.x, standHome.y)
        : ((!insideHome && !needsStoke && ht.fuel > 0 && warmSpot)
          ? this.moveToward(world, warmSpot.x, warmSpot.y)
          : this.moveAdjacentTo(world, wt.fireX, wt.fireY));
      if (movedHome) {
        this._wasWarmingAction = true;
        this._activeIntentTag = 'warming';
        if (this.warmth < warmExit) this.warmingUpIndoors = true;
        this.action = ht.fuel > 0 ? 'Heading home to lit stone hearth' : 'Hurrying to light home hearth';
        return true;
      }
      this.blacklistTarget(world, wt.fireX, wt.fireY, 150);
      this._warmingTarget = null;
      this.clearStaleWarmingAction();
      return false;
    }

    if (wt.kind === 'indoor') {
      if (!world.inBounds(wt.x, wt.y)) {
        this._warmingTarget = null;
        return false;
      }
      const destTile = world.grid[wt.y][wt.x];
      if (!destTile.isIndoors || destTile.onFire || this.isRoomBloodiedForMe(world, destTile.roomId) ||
          this.isTargetBlacklisted(world, wt.x, wt.y)) {
        this._warmingTarget = null;
        return false;
      }
      const roomLit = this.roomHasActiveHeat(world, destTile.roomId);
      const tryHandoffToUnlitHearth = () => {
        if (this.inventory.wood < 1 || !world.getRoomById) return false;
        const rm = world.getRoomById(destTile.roomId);
        if (!rm) return false;
        let hx = -1, hy = -1, ht = null;
        for (let ry = rm.minY; ry <= rm.maxY && hx < 0; ry++) {
          for (let rx = rm.minX; rx <= rm.maxX; rx++) {
            const rt = world.grid[ry][rx];
            if (rt && rt.type === T.HEARTH && !rt.onFire && rt.fuel < 110) {
              hx = rx; hy = ry; ht = rt;
              break;
            }
          }
        }
        if (hx < 0 || !ht) return false;
        const isMyEst = Boolean(this.homeRoomId > 0 && this.isInMyEstate && this.isInMyEstate(world, destTile.roomId));
        if (!isMyEst && this.canAccessFireTile && !this.canAccessFireTile(world, npcs, ht, hx, hy)) return false;
        const hd = Math.abs(hx - this.x) + Math.abs(hy - this.y);
        const insideDest = cur.isIndoors && !Sim.isAnyDoorTile(cur.type) && cur.roomId === destTile.roomId;
        if (isMyEst) {
          this._warmingTarget = { kind: 'home_hearth', x: wt.x, y: wt.y, fireX: hx, fireY: hy, roomId: destTile.roomId };
          if (hd <= 1 && insideDest) {
            this.inventory.wood--;
            ht.fuel += 145;
            ht.temp = 240;
            this._wasWarmingAction = false;
            this.action = 'Lighting home stone hearth';
            this.say('Warming our cabin by the stone hearth!', 'social');
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, hx, hy)) {
            this._wasWarmingAction = true;
            this._activeIntentTag = 'warming';
            this.action = 'Hurrying to light home hearth';
            return true;
          }
          return false;
        }
        if (hd <= 1) {
          this.inventory.wood--;
          ht.fuel = 180;
          ht.temp = 240;
          this._warmingTarget = { kind: 'fire', x: this.x, y: this.y, fireX: hx, fireY: hy, roomId: destTile.roomId };
          this._wasWarmingAction = false;
          this.action = 'Relit stone hearth!';
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return true;
        }
        if (this.moveAdjacentTo(world, hx, hy)) {
          this._wasWarmingAction = true;
          this._activeIntentTag = 'warming';
          this.action = 'Heading to relight hearth';
          return true;
        }
        return false;
      };
      if (!roomLit && (destTile.temp < 14 || this.warmth < 35)) {
        if (tryHandoffToUnlitHearth()) return true;
        if (this.homeRoomId > 0 && this.isInMyEstate && this.isInMyEstate(world, destTile.roomId)) {
          this.setCd(Sim.CD.UNHEATED_HOME, (world.tickCount || 0) + 55);
          this._shelteringIndoors = false;
          this._shelterCommitUntil = 0;
        }
        this._warmingTarget = null;
        this.clearStaleWarmingAction();
        return false;
      }
      if (cur.isIndoors && !Sim.isAnyDoorTile(cur.type) && cur.roomId === destTile.roomId) {
        if (!roomLit && (cur.temp < 14 || this.warmth < 35 || this.warmth <= (this._prevWarmth || this.warmth))) {
          if (tryHandoffToUnlitHearth()) return true;
          if (this.homeRoomId > 0 && this.isInMyEstate && this.isInMyEstate(world, destTile.roomId)) {
            this.setCd(Sim.CD.UNHEATED_HOME, (world.tickCount || 0) + 55);
            this._shelteringIndoors = false;
            this._shelterCommitUntil = 0;
          }
          this._warmingTarget = null;
          this.clearStaleWarmingAction();
          return false;
        }
        this._wasWarmingAction = false;
        if (this.warmth < warmExit) this.warmingUpIndoors = true;
        this.action = 'Warming up indoors';
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      if (this.moveToward(world, wt.x, wt.y)) {
        this._wasWarmingAction = true;
        this._activeIntentTag = 'warming';
        if (this.warmth < warmExit) this.warmingUpIndoors = true;
        this.action = 'Retreating indoors from freezing cold';
        return true;
      }
      this.blacklistTarget(world, wt.x, wt.y, 150);
      this._warmingTarget = null;
      return false;
    }

    if (wt.kind === 'fire') {
      if (!world.inBounds(wt.fireX, wt.fireY)) {
        this._warmingTarget = null;
        return false;
      }
      const fireTile = world.grid[wt.fireY][wt.fireX];
      const fireIsLit = world.isFireLit ? world.isFireLit(fireTile) : (fireTile.fuel > 0 && !fireTile.onFire);
      if (!fireIsLit || (fireTile.isIndoors && !this.canAccessFireTile(world, npcs, fireTile, wt.fireX, wt.fireY)) ||
          this.isTargetBlacklisted(world, wt.fireX, wt.fireY)) {
        this._warmingTarget = null;
        return false;
      }
      const dist = Math.abs(wt.fireX - this.x) + Math.abs(wt.fireY - this.y);
      const fireRm = world.roomGrid ? world.roomGrid[wt.fireY * world.w + wt.fireX] : (fireTile.roomId || 0);
      const myRm = world.roomGrid ? world.roomGrid[this.y * world.w + this.x] : (cur.roomId || 0);
      const sameRoom = fireTile.isIndoors && cur.isIndoors && fireRm > 0 && myRm === fireRm;
      const inWarmZone = fireTile.isIndoors
        ? sameRoom
        : (dist <= 1 || (dist === 2 && Math.abs(wt.fireX - this.x) === 1 && Math.abs(wt.fireY - this.y) === 1 && cur.temp >= 14));
      if (inWarmZone) {
        if (fireTile.isIndoors && this.warmth < warmExit) this.warmingUpIndoors = true;
        if (!cur.isIndoors && (cur.temp < 14 || (world.ambientTemp < 0 && this.warmth < 28 && this.warmth <= (this._prevWarmth || this.warmth)))) {
          const retreat = this.findWarmIndoorRetreatTile(world, npcs);
          if (retreat) {
            this._warmingTarget = { kind: 'indoor', x: retreat.x, y: retreat.y, fireX: -1, fireY: -1, roomId: world.grid[retreat.y][retreat.x].roomId };
            if (this.moveToward(world, retreat.x, retreat.y)) {
              this._wasWarmingAction = true;
              this._activeIntentTag = 'warming';
              if (this.warmth < warmExit) this.warmingUpIndoors = true;
              this.action = 'Retreating indoors from freezing cold';
              return true;
            }
          }
        }
        if (fireTile.fuel < 100 && this.inventory.wood > 0 && dist > 1) {
          const fFeed = (fireTile.isIndoors && this.findIndoorStandTileNear)
            ? (this.findIndoorStandTileNear(world, wt.fireX, wt.fireY) || { x: wt.fireX, y: wt.fireY })
            : { x: wt.fireX, y: wt.fireY };
          if (this.moveToward(world, fFeed.x, fFeed.y)) {
            this._wasWarmingAction = true;
            this._activeIntentTag = 'warming';
            this.action = 'Stepping up to feed fire';
            return true;
          }
        }
        this._wasWarmingAction = false;
        if (dist <= 1 && fireTile.fuel < 100 && this.inventory.wood > 0) {
          this.inventory.wood--;
          fireTile.fuel += fireTile.type === T.HEARTH ? 130 : 85;
          if (fireTile.type === T.HEARTH) fireTile.temp = 240;
          this.action = 'Feeding fire';
        } else {
          this.action = 'Warming & chatting by fire';
          if (this.calling === 'Drifter') this.extendCd(Sim.CD.DRIFT, world.tickCount + 140);
          if (this.isLawKeeper && this.isLawKeeper(world) && this.psyche < 82) {
            this.adjustPsyche(0.15, 'hearth_rest');
          }
          this.gossipNearFire(npcs, log);
          if (this.applySharedHearthSynergy) this.applySharedHearthSynergy(world, npcs);
        }
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      const stand = this.findWalkableFireNeighbor(world, wt.fireX, wt.fireY);
      if (!stand) {
        this.blacklistTarget(world, wt.fireX, wt.fireY, 150);
        this._warmingTarget = null;
        this.clearStaleWarmingAction();
        return false;
      }
      if (this.x === stand.x && this.y === stand.y) {
        this._wasWarmingAction = false;
        this._didStationaryWork = true;
        this.action = 'Warming & chatting by fire';
        this.moveCooldown = 4;
        return true;
      }
      const movedToFire = this.moveToward(world, stand.x, stand.y);
      if (movedToFire) {
        this._wasWarmingAction = true;
        this._activeIntentTag = 'warming';
        this.action = 'Heading to fire';
        return true;
      }
      this.blacklistTarget(world, wt.fireX, wt.fireY, 150);
      this._warmingTarget = null;
      this.clearStaleWarmingAction();
      return false;
    }

    this._warmingTarget = null;
    this.clearStaleWarmingAction();
    return false;
  },

  handleWarmthNeed(world, npcs, log) {
    const T = Sim.CONFIG.TILES;
    const warmExit = this.getWarmupExitTarget ? this.getWarmupExitTarget(world) : 76;
    const fullWarm = Math.max(warmExit, 78);
    if (this.warmth >= warmExit) this.warmingUpIndoors = false;
    if (this.warmth >= fullWarm) {
      this._warmingTarget = null;
      this._warmingUp = false;
      this.warmingUpIndoors = false;
      this._warmFailTicks = 0;
      this._pendingFireX = -1;
      this._pendingFireY = -1;
      this._pendingFireKind = 0;
      this.clearStaleWarmingAction();
      return false;
    }
    // v2.5.2: Clear active Frostward Tonic fetch & back off 80 ticks when warming up takes priority (prevents -20C oscillation!)
    if (this._actLockDomain === 'remedy_fetch' || this._remedyFetchItem === 'frostTonic') {
      if (this.clearActivityLock) this.clearActivityLock('remedy_fetch');
      this._remedyFetchItem = '';
      if (this.extendCd) this.extendCd(Sim.CD.REMEDY_FETCH, (world.tickCount || 0) + 80);
    }
    // v2.2.1a: Atomic arrival ignition for pending step-clear campfire/bonfire site
    if (this._pendingFireX >= 0 && this._pendingFireY >= 0) {
      const pfx = this._pendingFireX;
      const pfy = this._pendingFireY;
      const pKind = this._pendingFireKind;
      const pd = Math.abs(pfx - this.x) + Math.abs(pfy - this.y);
      if (pd === 1 && this.inventory.wood >= 2) {
        if (this.igniteCampfireAt(world, pfx, pfy, log, pKind === 2)) {
          return true;
        }
      }
      this._pendingFireX = -1;
      this._pendingFireY = -1;
      this._pendingFireKind = 0;
      this.setCd(Sim.CD.FIRE_RETRY, (world.tickCount || 0) + 50);
    }
    if (this._warmingTarget && this.stepLockedWarmingTarget(world, npcs, log)) {
      return true;
    }

    const isEmergencyFreeze = this.warmth < 28;
    const curStart = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;

    // 1. Check own enclosed estate Hearth (or lightable with carried wood; skip bloodied rooms upfront!)
    if (this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY)) {
      const homeHearth = this.findNearestReachableTile(world, T.HEARTH, 42, (t) => this.isInMyEstate(world, t.roomId) && !this.isRoomBloodiedForMe(world, t.roomId));
      if (!homeHearth && this.isHomeRoomBloodiedForMe(world) && this.seekAlternateShelterFromCorpse) {
        if (this.seekAlternateShelterFromCorpse(world, npcs, log, false)) return true;
      }
      if (homeHearth) {
        const hd = Math.abs(homeHearth.x - this.x) + Math.abs(homeHearth.y - this.y);
        const ht = world.grid[homeHearth.y][homeHearth.x];

        if (ht.fuel > 0 || (this.inventory.wood >= 1 && (!isEmergencyFreeze || hd <= 20))) {
          const warmSpot = this.findHomeTile(world, 'hearth') || { x: this.houseX, y: this.houseY };
          this._warmingTarget = {
            kind: 'home_hearth',
            x: warmSpot.x,
            y: warmSpot.y,
            fireX: homeHearth.x,
            fireY: homeHearth.y,
            roomId: ht.roomId
          };
          if (this.stepLockedWarmingTarget(world, npcs, log)) return true;
        }

        const nearbyLitFire = isEmergencyFreeze
          ? (this.findNearestReachableTile(world, T.HEARTH, 28, (t, tx, ty) => (world.isFireLit ? world.isFireLit(t) : t.fuel > 0) && this.canAccessFireTile(world, npcs, t, tx, ty)) ||
             this.findNearestReachableTile(world, T.CAMPFIRE, 28, (t, tx, ty) => (world.isFireLit ? world.isFireLit(t) : t.fuel > 0) && this.canAccessFireTile(world, npcs, t, tx, ty)))
          : null;

        if (!nearbyLitFire && this.inventory.wood < 1) {
          if (this.freeCarrySpace() < 1) {
            if (this.inventory.stone > 0) this.inventory.stone--;
            else if (this.inventory.berries > 0) this.inventory.berries--;
          }
          if (this.freeCarrySpace() > 0) {
            const woodVault = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
              return tile.storage && tile.storage.wood > 0 && this.isFriendlyStorage(world, tile, sx, sy);
            }, 48);
            if (woodVault) {
              const wd = Math.abs(woodVault.x - this.x) + Math.abs(woodVault.y - this.y);
              if (wd <= 1) {
                const st = world.grid[woodVault.y][woodVault.x].storage;
                const take = Math.min(2, st.wood, this.freeCarrySpace());
                if (take > 0) {
                  st.wood -= take;
                  this.inventory.wood += take;
                  this._wasWarmingAction = false;
                  this.action = 'Took firewood for home hearth';
                  this._didStationaryWork = true;
                  this.moveCooldown = 2;
                  return true;
                }
              } else if (this.moveAdjacentTo(world, woodVault.x, woodVault.y)) {
                this._wasWarmingAction = true;
                this._activeIntentTag = 'warming';
                this.action = 'Fetching wood for home hearth';
                return true;
              } else {
                this.blacklistTarget(world, woodVault.x, woodVault.y, 150);
              }
            }
            if (this.seekAndHarvest(world, T.TREE, 'Chopping wood for home hearth', log, true, 28)) return true;
          }
        }
      }
    }

    // 1b. If caught outdoors in sub-zero cold (< 35 warmth or warmingUpIndoors), lock an indoor warm room target first!
    if (curStart && !curStart.isIndoors && (this.warmingUpIndoors || this.warmth < 35 || (world.ambientTemp < 0 && this.warmth <= (this._prevWarmth || this.warmth) && this.warmth < 44))) {
      const indoorRetreat = this.findWarmIndoorRetreatTile(world, npcs);
      if (indoorRetreat) {
        const retDist = Math.abs(indoorRetreat.x - this.x) + Math.abs(indoorRetreat.y - this.y);
        const preferEmergencyFire = this.warmth < 20 && this.inventory.wood >= 2 && retDist > 14;
        if (!preferEmergencyFire) {
          this._warmingTarget = {
            kind: 'indoor',
            x: indoorRetreat.x,
            y: indoorRetreat.y,
            fireX: -1,
            fireY: -1,
            roomId: world.grid[indoorRetreat.y][indoorRetreat.x].roomId
          };
          if (this.stepLockedWarmingTarget(world, npcs, log)) return true;
        }
      }
    }

    // 2. Seek an active LIT Hearth or Campfire nearby (prefer indoor hearths over wind-chilled campfires in winter; skip Boarding Halls & locked private estates!)
    const searchRadius = this.warmingUpIndoors ? 48 : (isEmergencyFreeze ? 32 : Math.floor(10 + this.dna.sociability * 18));
    let firePos = this.findNearestReachableTile(world, T.HEARTH, searchRadius, (t, tx, ty) => (world.isFireLit ? world.isFireLit(t) : t.fuel > 0) && this.canAccessFireTile(world, npcs, t, tx, ty));
    const campPos = this.findNearestReachableTile(world, T.CAMPFIRE, searchRadius, (t, tx, ty) => (world.isFireLit ? world.isFireLit(t) : t.fuel > 0) && this.canAccessFireTile(world, npcs, t, tx, ty));
    if (campPos && (!firePos || (world.ambientTemp >= 0 && (Math.abs(campPos.x - this.x) + Math.abs(campPos.y - this.y)) < (Math.abs(firePos.x - this.x) + Math.abs(firePos.y - this.y))))) {
      firePos = campPos;
    }

    if (firePos) {
      const stand = this.findWalkableFireNeighbor(world, firePos.x, firePos.y);
      if (!stand) {
        this.blacklistTarget(world, firePos.x, firePos.y, 150);
      } else {
        const fireTile = world.grid[firePos.y][firePos.x];
        this._warmingTarget = {
          kind: 'fire',
          x: stand.x,
          y: stand.y,
          fireX: firePos.x,
          fireY: firePos.y,
          roomId: fireTile.roomId || 0
        };
        if (this.stepLockedWarmingTarget(world, npcs, log)) return true;
      }
    }

    // 3. Reuse an extinguished Stone Hearth (1 wood) or existing outdoor Ash firepit (2 wood) within 16 tiles!
    const unlitHearth = this.findNearestReachableTile(world, T.HEARTH, 16, (t, tx, ty) => t.fuel <= 0 && this.canAccessFireTile(world, npcs, t, tx, ty));
    if (unlitHearth && this.inventory.wood >= 1) {
      const d = Math.abs(unlitHearth.x - this.x) + Math.abs(unlitHearth.y - this.y);
      if (d <= 1) {
        const ht = world.grid[unlitHearth.y][unlitHearth.x];
        ht.fuel = 180;
        ht.temp = 240;
        this.inventory.wood -= 1;
        this._wasWarmingAction = false;
        this.action = 'Relit stone hearth!';
        this._didStationaryWork = true;
        this.say('Relit the stone hearth!', 'social', true);
        this.moveCooldown = 4;
        return true;
      } else if (this.moveAdjacentTo(world, unlitHearth.x, unlitHearth.y)) {
        this._wasWarmingAction = true;
        this._activeIntentTag = 'warming';
        this.action = 'Heading to relight hearth';
        return true;
      } else {
        this.blacklistTarget(world, unlitHearth.x, unlitHearth.y, 150);
      }
    }

    if (this.inventory.wood >= 2) {
      if (this.onCd(Sim.CD.FIRE_RETRY, world.tickCount)) {
        return false;
      }
      const emberClear = (fx, fy, rad) => {
        if (world.isTileEmberClear && !world.isTileEmberClear(fx, fy)) return false;
        if (world.canPlaceOutdoorCampfireAt && !world.canPlaceOutdoorCampfireAt(fx, fy)) return false;
        const scanR = Math.max(rad, 3);
        for (let cdy = -scanR; cdy <= scanR; cdy++) {
          for (let cdx = -scanR; cdx <= scanR; cdx++) {
            const nx = fx + cdx, ny = fy + cdy;
            if (!world.inBounds(nx, ny)) continue;
            const nIdx = ny * world.w + nx;
            const nt = world.grid[ny][nx];
            const ntp = nt.type;
            if (Math.abs(cdx) <= 3 && Math.abs(cdy) <= 3 &&
                ntp === T.CAMPFIRE && !nt.isIndoors && nt.fuel > 0 && (nx !== fx || ny !== fy)) {
              return false;
            }
            if (Math.abs(cdx) <= rad && Math.abs(cdy) <= rad &&
                (ntp === T.WOOD_WALL || ntp === T.HARDWOOD_WALL || Sim.isAnyDoorTile(ntp) ||
                 (world.roomGrid && world.roomGrid[nIdx] > 0))) {
              return false;
            }
          }
        }
        return true;
      };
      const oldAshPit = this.findNearestReachableTile(world, T.ASH, 8, (t, ax, ay) => !t.isIndoors && !(world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(ax, ay)) && emberClear(ax, ay, 3)) ||
                        (this.warmth < 25 ? this.findNearestReachableTile(world, T.ASH, 8, (t, ax, ay) => !t.isIndoors && !(world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(ax, ay)) && emberClear(ax, ay, 2)) : null);
      if (oldAshPit) {
        const d = Math.abs(oldAshPit.x - this.x) + Math.abs(oldAshPit.y - this.y);
        if (d === 1) {
          if (this.igniteCampfireAt(world, oldAshPit.x, oldAshPit.y, log, true)) return true;
        } else if (d === 0) {
          for (let dir = 0; dir < 4; dir++) {
            const nx = this.x + DIRS_4[dir][0];
            const ny = this.y + DIRS_4[dir][1];
            if (world.inBounds(nx, ny) && this.canStepBetween(world, this.x, this.y, nx, ny)) {
              this._pendingFireX = this.x;
              this._pendingFireY = this.y;
              this._pendingFireKind = 2;
              this.commitFootstep(world, nx, ny, 0);
              this._targetX = -1;
              this._targetY = -1;
              this.action = 'Stepping clear to light campfire';
              return true;
            }
          }
          this.setCd(Sim.CD.FIRE_RETRY, (world.tickCount || 0) + 50);
          return false;
        } else if (this.moveAdjacentTo(world, oldAshPit.x, oldAshPit.y)) {
          this._wasWarmingAction = true;
          this._activeIntentTag = 'warming';
          this.action = 'Heading to old firepit';
          return true;
        } else {
          this.blacklistTarget(world, oldAshPit.x, oldAshPit.y, 150);
        }
      }

      // Physics danger vs learned fire safety indoors!
      const curTile = world.grid[this.y][this.x];
      if (curTile.isIndoors && this.memory.fireFear >= 0.30) {
        const outSpot = this.findNearestReachableTile(world, T.DIRT, 8, (t) => !t.isIndoors) ||
                        this.findNearestReachableTile(world, T.GRASS, 8, (t) => !t.isIndoors);
        if (outSpot && this.moveToward(world, outSpot.x, outSpot.y)) {
          this.action = 'Stepping outdoors to light fire';
          this.say('Open campfire indoors would torch the roof!');
          return true;
        }
      }

      // A. v2.2.1a: If already adjacent (dist === 1) to a valid outdoor clear tile, ignite directly WITHOUT stepping onto it!
      const reqRad = this.warmth < 25 ? 2 : 3;
      if (!curTile.isIndoors) {
        for (let dir = 0; dir < 4; dir++) {
          const fx = this.x + DIRS_4[dir][0];
          const fy = this.y + DIRS_4[dir][1];
          if (!world.inBounds(fx, fy)) continue;
          const ft = world.grid[fy][fx];
          if (!ft || ft.isIndoors || ft.onFire) continue;
          if (ft.type !== T.GRASS && ft.type !== T.DIRT && ft.type !== T.ASH) continue;
          if (world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(fx, fy)) continue;
          if (!emberClear(fx, fy, reqRad)) continue;
          if (this.igniteCampfireAt(world, fx, fy, log, ft.type === T.ASH)) return true;
        }
      }

      // B. v2.2.1a: Standing ON a valid fire site -> record (_pendingFireX, _pendingFireY), step 1 tile off, ignite atomically on arrival!
      const canLightHere = (curTile.type === T.GRASS || curTile.type === T.DIRT || curTile.type === T.ASH ||
                            (curTile.isIndoors && curTile.type.isFloor)) &&
                           !(world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(this.x, this.y));
      const hereClear = curTile.isIndoors || emberClear(this.x, this.y, reqRad);
      if (canLightHere && hereClear) {
        for (let dir = 0; dir < 4; dir++) {
          const nx = this.x + DIRS_4[dir][0];
          const ny = this.y + DIRS_4[dir][1];
          if (world.inBounds(nx, ny) && (nx !== this.x || ny !== this.y) &&
              this.canStepBetween(world, this.x, this.y, nx, ny)) {
            this._pendingFireX = this.x;
            this._pendingFireY = this.y;
            this._pendingFireKind = curTile.type === T.ASH ? 2 : 1;
            this.commitFootstep(world, nx, ny, 0);
            this._targetX = -1;
            this._targetY = -1;
            this.action = 'Stepping clear to light campfire';
            return true;
          }
        }
        if (curTile.isIndoors) {
          return this.igniteCampfireAt(world, this.x, this.y, log, false);
        }
        this.setCd(Sim.CD.FIRE_RETRY, (world.tickCount || 0) + 50);
        return false;
      }

      // C. Neither current tile nor adjacent neighbors are ember-clear -> route ADJACENT to the nearest clear spot!
      const safeSpot = this.findNearestReachableTile(world, T.DIRT, 14, (t, sx, sy) => (sx !== this.x || sy !== this.y) && !t.isIndoors && !(world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(sx, sy)) && emberClear(sx, sy, 3)) ||
                       this.findNearestReachableTile(world, T.GRASS, 14, (t, sx, sy) => (sx !== this.x || sy !== this.y) && !t.isIndoors && !(world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(sx, sy)) && emberClear(sx, sy, 3)) ||
                       (this.warmth < 25 ? (
                         this.findNearestReachableTile(world, T.DIRT, 12, (t, sx, sy) => (sx !== this.x || sy !== this.y) && !t.isIndoors && !(world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(sx, sy)) && emberClear(sx, sy, 2)) ||
                         this.findNearestReachableTile(world, T.GRASS, 12, (t, sx, sy) => (sx !== this.x || sy !== this.y) && !t.isIndoors && !(world.hasProtectedCorpseOrCrimeScene && world.hasProtectedCorpseOrCrimeScene(sx, sy)) && emberClear(sx, sy, 2))
                       ) : null);
      if (safeSpot) {
        const sd = Math.abs(safeSpot.x - this.x) + Math.abs(safeSpot.y - this.y);
        if (sd === 1) {
          const st = world.grid[safeSpot.y][safeSpot.x];
          if (this.igniteCampfireAt(world, safeSpot.x, safeSpot.y, log, st && st.type === T.ASH)) return true;
        } else if (sd > 1 && this.moveAdjacentTo(world, safeSpot.x, safeSpot.y)) {
          this.action = 'Stepping clear to light campfire';
          return true;
        }
      }
      this._targetX = -1;
      this._targetY = -1;
      this._pendingFireX = -1;
      this._pendingFireY = -1;
      this._pendingFireKind = 0;
      this.setCd(Sim.CD.FIRE_RETRY, (world.tickCount || 0) + 50);
      return false;
    } else {
      if (this.freeCarrySpace() < 2) {
        if (this.inventory.stone > 0) this.inventory.stone--;
        else if (this.inventory.berries > 1) this.inventory.berries--;
        else if (this.freeCarrySpace() < 1 && this.inventory.rations > 2) this.inventory.rations--;
      }
      // Check friendly home/camp crate or granary for stockpiled winter firewood first!
      if (this.freeCarrySpace() > 0) {
        const woodVault = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
          return tile.storage && tile.storage.wood > 0 && this.isFriendlyStorage(world, tile, sx, sy);
        }, 48);
        if (woodVault) {
          const wd = Math.abs(woodVault.x - this.x) + Math.abs(woodVault.y - this.y);
          if (wd <= 1) {
            const st = world.grid[woodVault.y][woodVault.x].storage;
            const take = Math.min(2, st.wood, this.freeCarrySpace());
            if (take > 0) {
              st.wood -= take;
              this.inventory.wood += take;
              this._wasWarmingAction = false;
              this.action = 'Took firewood from stores';
              this._didStationaryWork = true;
              this.moveCooldown = 2;
              return true;
            }
          } else if (this.moveAdjacentTo(world, woodVault.x, woodVault.y)) {
            this._wasWarmingAction = true;
            this._activeIntentTag = 'warming';
            this.action = 'Fetching logs from woodpile';
            return true;
          } else {
            this.blacklistTarget(world, woodVault.x, woodVault.y, 150);
          }
        }
      }
      if (this.getStage() === 'Adult' && this.trySalvageRuin(world, npcs, 'wood', log)) return true;
      if (this.seekAndHarvest(world, T.TREE, 'Chopping wood (freezing!)', log, true, 30)) return true;
      if (this.seekAndHarvest(world, T.TREE, 'Chopping wood (freezing!)', log, false, 36)) return true;
      if (this.homeRoomId > 0 && this.stepIndoorHomeLife(world, npcs, log)) return true;
      this.wander(world, npcs, log);
      this.action = 'Searching for warmth & firewood';
      return true;
    }
  },

  depositSurplusBerriesBeforeLodging(world, hall) {
    if (!world || !hall) return 0;
    const hasSurplus = (this.inventory.berries || 0) > 1 || (this.inventory.rawMeat || 0) > 0 ||
                       (this.inventory.rawHide || 0) > 0 || (this.inventory.smokedMeat || 0) > 0 ||
                       (this.inventory.curedLeather || 0) > 0;
    if (!hasSurplus) return 0;
    const T = Sim.CONFIG.TILES;
    let deposited = 0;
    const stores = world._storageTiles || [];
    const ax = hall.doorX >= 0 ? hall.doorX : hall.stairsX;
    const ay = hall.doorY >= 0 ? hall.doorY : hall.stairsY;

    // 0. Deposit raw hunted meat/hide onto outdoor Drying Racks, and finished smokedMeat/curedLeather into outdoor communal crates/granaries!
    for (let i = 0; i < stores.length; i++) {
      if ((this.inventory.rawMeat || 0) <= 0 && (this.inventory.rawHide || 0) <= 0 &&
          (this.inventory.smokedMeat || 0) <= 0 && (this.inventory.curedLeather || 0) <= 0) {
        break;
      }
      const sx = stores[i].x;
      const sy = stores[i].y;
      if (!world.inBounds(sx, sy)) continue;
      const t = world.grid[sy][sx];
      if (!t || !t.storage || t.onFire || t.isIndoors) continue;
      if ((Math.abs(sx - ax) + Math.abs(sy - ay)) > 16 || !this.isFriendlyStorage(world, t, sx, sy)) continue;
      let space = Math.max(0, (t.type.cap || 16) - world.getStorageUsed(t.storage));
      if (space <= 0) continue;
      if (t.type === T.DRYING_RACK) {
        if ((this.inventory.rawMeat || 0) > 0 && space > 0) {
          const g = Math.min(space, this.inventory.rawMeat);
          t.storage.rawMeat = (t.storage.rawMeat || 0) + g;
          this.inventory.rawMeat -= g;
          space -= g;
          deposited += g;
        }
        if ((this.inventory.rawHide || 0) > 0 && space > 0) {
          const g = Math.min(space, this.inventory.rawHide);
          t.storage.rawHide = (t.storage.rawHide || 0) + g;
          this.inventory.rawHide -= g;
          space -= g;
          deposited += g;
        }
      } else if (t.type === T.STONE_GRANARY || t.type === T.WOOD_CRATE) {
        if ((this.inventory.smokedMeat || 0) > 0 && space > 0) {
          const g = Math.min(space, this.inventory.smokedMeat);
          t.storage.smokedMeat = (t.storage.smokedMeat || 0) + g;
          this.inventory.smokedMeat -= g;
          space -= g;
          deposited += g;
        }
        if ((this.inventory.curedLeather || 0) > 0 && space > 0) {
          const g = Math.min(space, this.inventory.curedLeather);
          t.storage.curedLeather = (t.storage.curedLeather || 0) + g;
          this.inventory.curedLeather -= g;
          space -= g;
          deposited += g;
        }
      }
    }

    // 1. Prefer friendly Drying Racks within 12 tiles (or inside Boarding Hall), keeping only 1 meal berry in pocket!
    for (let i = 0; i < stores.length && (this.inventory.berries || 0) > 1; i++) {
      const sx = stores[i].x;
      const sy = stores[i].y;
      if (!world.inBounds(sx, sy)) continue;
      const t = world.grid[sy][sx];
      if (!t || t.type !== T.DRYING_RACK || !t.storage || t.onFire) continue;
      const inHall = t.isIndoors && t.roomId === hall.roomId;
      if (!inHall && (Math.abs(sx - ax) + Math.abs(sy - ay)) > 12) continue;
      if (!inHall && !this.isFriendlyStorage(world, t, sx, sy)) continue;
      const space = Math.max(0, (T.DRYING_RACK.cap || 12) - ((t.storage.berries || 0) + (t.storage.rations || 0)));
      if (space <= 0) continue;
      const give = Math.min(space, this.inventory.berries - 1);
      t.storage.berries = (t.storage.berries || 0) + give;
      t.storage.lastCheckedTick = world.tickCount;
      this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - give);
      deposited += give;
    }

    // 2. Deposit remaining surplus berries (> 2) into Boarding Hall indoor crate or nearby communal crate/granary
    for (let pass = 0; pass < 2 && (this.inventory.berries || 0) > 2; pass++) {
      for (let i = 0; i < stores.length && (this.inventory.berries || 0) > 2; i++) {
        const sx = stores[i].x;
        const sy = stores[i].y;
        if (!world.inBounds(sx, sy)) continue;
        const t = world.grid[sy][sx];
        if (!t || (t.type !== T.WOOD_CRATE && t.type !== T.STONE_GRANARY) || !t.storage || t.onFire) continue;
        const inHall = t.isIndoors && t.roomId === hall.roomId;
        if (pass === 0 && !inHall) continue;
        if (pass === 1 && (inHall || (Math.abs(sx - ax) + Math.abs(sy - ay)) > 12 || !this.isFriendlyStorage(world, t, sx, sy))) continue;
        const space = Math.max(0, (t.type.cap || 30) - world.getStorageUsed(t.storage));
        if (space <= 0) continue;
        const give = Math.min(space, this.inventory.berries - 2);
        t.storage.berries = (t.storage.berries || 0) + give;
        t.storage.lastCheckedTick = world.tickCount;
        this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - give);
        deposited += give;
      }
    }
    return deposited;
  },

  enterBoardingLodging(world, hall) {
    if (!world || !hall) return false;
    this.depositSurplusBerriesBeforeLodging(world, hall);
    this.inLodging = true;
    this.lodgingEstateId = hall.estateId;
    this.lodgingFloor = (this.id % 2 === 0) ? 'upper' : 'lower';
    this._lodgingStayUntil = world.tickCount + 150;
    this.homeRoomId = hall.roomId;
    this.houseX = hall.stairsX;
    this.houseY = hall.stairsY;
    this.x = hall.stairsX;
    this.y = hall.stairsY;
    this.rx = hall.stairsX;
    this.ry = hall.stairsY;
    this.bubble = null;
    this.isSleeping = (world.hour >= 21.5 || world.hour < 6.0);
    this.action = this.lodgingFloor === 'upper' ? 'Upstairs in Boarding Loft' : 'Resting in Lower Bunks';
    return true;
  },

  exitBoardingLodging(world, toExterior = false) {
    const eid = this.lodgingEstateId;
    let hall = null;
    if (world && world.boardingHalls) {
      for (let i = 0; i < world.boardingHalls.length; i++) {
        if (world.boardingHalls[i].estateId === eid) { hall = world.boardingHalls[i]; break; }
      }
    }
    this.inLodging = false;
    this.lodgingFloor = '';
    this.isSleeping = false;
    if (world) {
      this.extendCd(Sim.CD.LODGING_EXIT, world.tickCount + 120);
      this._outdoorCommitUntil = Math.max(this._outdoorCommitUntil || 0, world.tickCount + 120);
    }
    if (hall && world) {
      let ex = hall.stairsX;
      let ey = hall.stairsY;
      if (toExterior) {
        ex = hall.doorX;
        ey = hall.doorY;
        const dirs = Sim.NPCHelpers.DIRS_4;
        for (let di = 0; di < 4; di++) {
          const nx = hall.doorX + dirs[di][0];
          const ny = hall.doorY + dirs[di][1];
          if (world.inBounds(nx, ny)) {
            const nt = world.grid[ny][nx];
            if (nt && !nt.isIndoors && !nt.onFire && nt.type && nt.type.walkable) {
              ex = nx; ey = ny; break;
            }
          }
        }
      } else if (world.findOpenIndoorFloorTile) {
        const px = hall.hearthX >= 0 ? hall.hearthX : hall.stairsX;
        const py = hall.hearthY >= 0 ? hall.hearthY : hall.stairsY;
        const open = world.findOpenIndoorFloorTile(hall.roomId, px, py, this._npcs, this.id);
        if (open) { ex = open.x; ey = open.y; }
      }
      if (world.inBounds(ex, ey)) {
        this.x = ex; this.y = ey; this.rx = ex; this.ry = ey;
      }
    }
    return true;
  },

  tryStokeBoardingHallEveningHearth(world, npcs, log) {
    if (!world || world.hour < 18.0 || world.hour >= 23.0) return false;
    if (!world.boardingHalls || world.boardingHalls.length === 0) return false;
    const T = Sim.CONFIG.TILES;
    let hall = null;
    if (this.isCommonfolk && world.getAssignedBoardingHall) {
      hall = world.getAssignedBoardingHall(this, npcs);
    } else if (this.calling === 'Provisioner') {
      let bestD = 25;
      for (let i = 0; i < world.boardingHalls.length; i++) {
        const bh = world.boardingHalls[i];
        if (!bh || (world.isBoardingHallBurning && world.isBoardingHallBurning(bh.estateId))) continue;
        if (bh.hearthX < 0 || bh.hearthY < 0) continue;
        const d = Math.abs(bh.hearthX - this.x) + Math.abs(bh.hearthY - this.y);
        if (d < bestD) { bestD = d; hall = bh; }
      }
    }
    if (!hall || (world.isBoardingHallBurning && world.isBoardingHallBurning(hall.estateId))) return false;
    if (hall.hearthX < 0 || hall.hearthY < 0 || !world.inBounds(hall.hearthX, hall.hearthY)) return false;
    const ht = world.grid[hall.hearthY][hall.hearthX];
    if (!ht || ht.type !== T.HEARTH || ht.onFire || (ht.fuel || 0) >= 90) return false;

    if ((this.inventory.wood || 0) >= 1) {
      const cheb = Math.max(Math.abs(hall.hearthX - this.x), Math.abs(hall.hearthY - this.y));
      const sameRm = !this.isInSameIndoorRoomAs || this.isInSameIndoorRoomAs(world, hall.hearthX, hall.hearthY);
      if (cheb <= 1 && sameRm) {
        this.inventory.wood--;
        ht.fuel = Math.min(240, (ht.fuel || 0) + 150);
        ht.temp = 240;
        world.lightDirty = true;
        this.action = 'Stoking Boarding Hall hearth';
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      if (this.moveAdjacentTo(world, hall.hearthX, hall.hearthY)) {
        this.action = 'Heading to stoke Boarding Hall hearth';
        return true;
      }
      return false;
    }
    if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 1, 20)) {
      this.action = 'Fetching firewood for Boarding Hall hearth';
      return true;
    }
    return false;
  },

  stepIndoorHomeLife(world, npcs, log) {
    const T = Sim.CONFIG.TILES;
    const carriedFood = Sim.NPCHelpers.countEdibleFood(this.inventory);
    if (this.isCommonfolk && world.getAssignedBoardingHall) {
      if (this.hunger < 15) {
        if (carriedFood > 0) {
          if (this.consumeCarriedMeal && this.consumeCarriedMeal(world, this.situation, false)) return true;
          if (this.tryEmergencyEatFromInventory && this.tryEmergencyEatFromInventory(world, this.situation, false)) return true;
        }
        this._shelteringIndoors = false;
        this._warmthRetreatLock = false;
        this.warmingUpIndoors = false;
        this._emptyGranaryBackoffUntil = 0;
        if (this.withdrawFoodFromStorage(world)) return true;
        return false;
      }
      if (this.hunger < 28 && carriedFood === 0) {
        this._shelteringIndoors = false;
        if (this.withdrawFoodFromStorage(world)) return true;
        return false;
      }
      if (world.hour >= 18.0 && world.hour < 23.0 && this.tryStokeBoardingHallEveningHearth(world, npcs, log)) {
        return true;
      }
      const hardShelterNow = world.weather === 'Snow' || this.warmth < 35 || world.hour >= 21.5 || world.hour < 6.0;
      if (!hardShelterNow && this.onCd(Sim.CD.LODGING_EXIT, world.tickCount)) {
        return false;
      }
      if (this._actLockDomain === 'forage_trip' && world.tickCount < (this._actLockUntil || 0) &&
          this.warmth >= 40 && world.hour >= 6.0 && world.hour < 21.0) {
        return false;
      }
      const needsLoftShelter = Boolean(
        this._shelteringIndoors ||
        world.weather === 'Snow' ||
        this.warmth < 55 ||
        world.hour >= 21.0 ||
        world.hour < 6.0
      );
      if (!needsLoftShelter) {
        return false;
      }
      const isCalmDay = world.hour >= 6.0 && world.hour < 21.0 && world.weather !== 'Snow' && this.warmth >= 45;
      if (isCalmDay && ((this.hunger < 52 && carriedFood === 0) || world.tickCount < (this._outdoorCommitUntil || 0))) {
        return false;
      }
      const hall = world.getAssignedBoardingHall(this, npcs);
      if (hall && !world.isBoardingHallBurning(hall.estateId)) {
        const curT = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
        const inHallRoom = Boolean(curT && curT.isIndoors && curT.roomId === hall.roomId);
        const cheb = Math.max(Math.abs(hall.stairsX - this.x), Math.abs(hall.stairsY - this.y));
        if ((inHallRoom && cheb <= 1) || (this.x === hall.stairsX && this.y === hall.stairsY)) {
          return this.enterBoardingLodging(world, hall);
        }
        if (this.moveToward(world, hall.stairsX, hall.stairsY)) {
          this._indoorDwellUntil = Math.max(this._indoorDwellUntil || 0, world.tickCount + 90);
          this.action = 'Heading to Boarding Loft';
          return true;
        }
        if (inHallRoom) {
          return this.enterBoardingLodging(world, hall);
        }
        this.extendCd(Sim.CD.LODGING_EXIT, world.tickCount + 30);
      }
      return false;
    }
    if (this.homeRoomId <= 0) return false;
    // v1.7.2: Never starve while resting warm & safe indoors!
    if (this.hunger < 15) {
      if (carriedFood > 0) {
        if (this.consumeCarriedMeal && this.consumeCarriedMeal(world, this.situation, false)) return true;
        if (this.tryEmergencyEatFromInventory && this.tryEmergencyEatFromInventory(world, this.situation, false)) return true;
      }
      this._shelteringIndoors = false;
      this._warmthRetreatLock = false;
      this.warmingUpIndoors = false;
      this._emptyGranaryBackoffUntil = 0;
      if (this.withdrawFoodFromStorage(world)) return true;
      return false;
    }
    if (this.hunger < 28 && carriedFood === 0) {
      this._shelteringIndoors = false;
      this._warmthRetreatLock = false;
      if (this.withdrawFoodFromStorage(world)) return true;
      return false;
    }
    const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    const shelterDest = this.findHomeTile(world, 'hearth');
    const shelterTile = (shelterDest && world.inBounds(shelterDest.x, shelterDest.y)) ? world.grid[shelterDest.y][shelterDest.x] : null;
    if (!shelterDest || (shelterTile && this.isRoomBloodiedForMe(world, shelterTile.roomId))) {
      if ((this.isHomeRoomBloodiedForMe(world) || (myEstId > 0 && world.estateHasUnburiedCorpse && world.estateHasUnburiedCorpse(myEstId))) &&
          !this.hasTrait('bloodthirsty') && !this.hasTrait('cold_blooded') && this.seekAlternateShelterFromCorpse) {
        return this.seekAlternateShelterFromCorpse(world, npcs, log, false);
      }
      if (!shelterDest) return false;
    }

    const shelterRm = (shelterTile && shelterTile.roomId > 0) ? shelterTile.roomId : this.homeRoomId;
    const homeLit = this.roomHasActiveHeat(world, shelterRm);
    if (!homeLit && this.onCd(Sim.CD.UNHEATED_HOME, world.tickCount)) {
      return false;
    }
    if (!homeLit && this.inventory.wood < 1 && (this.warmth < 55 || world.weather === 'Snow' || world.ambientTemp < 4)) {
      this.setCd(Sim.CD.UNHEATED_HOME, (world.tickCount || 0) + 55);
      this._shelteringIndoors = false;
      this._warmthRetreatLock = false;
      this._shelterCommitUntil = 0;
      if (this.handleWarmthNeed(world, npcs, log)) return true;
      return false;
    }

    const cur = world.grid[this.y][this.x];
    const onMyInteriorDoor = Sim.isHouseDoorTile(cur.type) && cur.doorRoomId > 0 && cur.doorRoomIdB > 0 && this.isInMyEstate(world, cur.doorRoomId);
    const inHearthRoom = cur.isIndoors && !Sim.isAnyDoorTile(cur.type) && this.isInMyEstate(world, cur.roomId);

    // If already inside our estate (or crossing an interior partition door) with firewood, tend a low indoor Hearth FIRST so doorway-adjacent hearths never ping-pong!
    if ((inHearthRoom || onMyInteriorDoor) && this.inventory.wood >= 1) {
      const homeHearth = this.findNearestReachableTile(world, T.HEARTH, 10, (t) => this.isInMyEstate(world, t.roomId));
      if (homeHearth) {
        const ht = world.grid[homeHearth.y][homeHearth.x];
        if (ht.fuel < 120) {
          const d = Math.abs(homeHearth.x - this.x) + Math.abs(homeHearth.y - this.y);
          const sameHRm = !this.isInSameIndoorRoomAs || this.isInSameIndoorRoomAs(world, homeHearth.x, homeHearth.y);
          if (d <= 1 && sameHRm && !onMyInteriorDoor) {
            this.inventory.wood--;
            ht.fuel += 135;
            ht.temp = 240;
            this.action = 'Tending indoor stone hearth';
            this._didStationaryWork = true;
            if (Math.random() < 0.12) this.say('Keeping our home hearth warm & glowing!', 'social');
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, homeHearth.x, homeHearth.y)) {
            if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
            this._stashBerryCooldownUntil = Math.max(this._stashBerryCooldownUntil || 0, world.tickCount + 45);
            this.action = 'Heading to tend indoor hearth';
            return true;
          }
        }
      }
    }

    // v1.1.0: Never stop on a WOOD_DOOR — walk all the way onto an interior Hearth Room floor tile!
    if (!inHearthRoom || this.blocksAnyDoorway(world, this.x, this.y)) {
      if ((this.x !== shelterDest.x || this.y !== shelterDest.y) && this.moveToward(world, shelterDest.x, shelterDest.y)) {
        const isStorm = world.weather === 'Rain' || world.weather === 'Snow';
        this._indoorDwellUntil = Math.max(this._indoorDwellUntil || 0, world.tickCount + (isStorm ? 180 : 40));
        if (world.weather === 'Rain') this._rainShelterUntil = Math.max(this._rainShelterUntil || 0, world.tickCount + 120);
        if (this._actLockDomain === 'quarry_trek') this.clearActivityLock('quarry_trek');
        this._quarryWeatherCdUntil = Math.max(this._quarryWeatherCdUntil || 0, world.tickCount + 90);
        if (this.warmth < 55) this._warmthRetreatLock = true;
        if (this.clearTaskCommit) this.clearTaskCommit('stash_berries');
        this._stashBerryCooldownUntil = Math.max(this._stashBerryCooldownUntil || 0, world.tickCount + 45);
        this.action = world.weather === 'Snow' ? 'Heading home out of the snow' : (isStorm ? 'Heading home out of the rain' : 'Retreating home for warmth');
        if (Math.random() < 0.04) {
          this.say(world.weather === 'Snow' ? Sim.pickBark(SURV_BARKS_SNOW_GO, this, world, 5) : (isStorm ? Sim.pickBark(SURV_BARKS_RAIN_GO, this, world, 9) : 'Heading inside for the night.'));
        }
        return true;
      }
      if (!inHearthRoom) return false;
    }

    // Inside our cozy roofed Hearth Room: refresh indoor dwell hysteresis while storming/chilly (180t for storms!)
    const homeWarmExit = this.getWarmupExitTarget ? this.getWarmupExitTarget(world) : 76;
    if (this.warmth >= homeWarmExit) this._warmthRetreatLock = false;
    if (world.weather === 'Rain' || world.weather === 'Snow' || this.warmth < 75) {
      const stormHold = (world.weather === 'Rain' || world.weather === 'Snow') ? 180 : 40;
      this._indoorDwellUntil = Math.max(this._indoorDwellUntil || 0, world.tickCount + stormHold);
      if (world.weather === 'Rain') this._rainShelterUntil = Math.max(this._rainShelterUntil || 0, world.tickCount + 90);
    }

    this.action = world.weather === 'Snow'
      ? 'Warm indoors during snowfall'
      : (world.weather === 'Rain' ? 'Dry indoors while it rains' : 'Resting warm & safe indoors');
    if (this.calling === 'Drifter') this.extendCd(Sim.CD.DRIFT, world.tickCount + 140);
    this._didStationaryWork = true;
    if (world.weather === 'Snow' && Math.random() < 0.04) {
      this.say('Bitter snow outside—thankful for our hearth and dried rations.', 'social');
    } else if (world.weather === 'Rain' && Math.random() < 0.04) {
      this.say(this.wantsStone()
        ? 'Nasty storm out there—glad we built in stone.'
        : 'Listen to that rain... glad we have a roof overhead.', 'social');
    } else if (Math.random() < 0.025) {
      this.say(Sim.pickBark(SURV_BARKS_WARM_IN, this, world, 13), 'social');
    }
    this.trySocialConversation(world, npcs);
    this.gossipNearFire(npcs, log);
    this.moveCooldown = 5;
    return true;
  },

  getSleepLocationLabel(world, tile = null, inBed = false) {
    const cur = tile || (world && world.inBounds && world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null);
    if (cur && world) {
      const hereRoom = (cur.roomId > 0 && world.getRoomById) ? world.getRoomById(cur.roomId) : null;
      const hereEst = (cur.roomId > 0 && world.getEstateByRoomId) ? world.getEstateByRoomId(cur.roomId) : null;
      if ((hereRoom && hereRoom.isMootHall) || (hereEst && hereEst.isMootHall) ||
          (world.isTileInMootHall && world.isTileInMootHall(this.x, this.y))) {
        return 'Sleeping in Town Hall';
      }
      if ((hereRoom && hereRoom.isTavern) || (hereEst && hereEst.isTavern) ||
          (world.isInsideTavern && world.isInsideTavern(this.x, this.y))) {
        return 'Sleeping in Mead Hall';
      }
      if ((hereRoom && hereRoom.isBoardingHallRoom) || (hereEst && hereEst.isBoardingHall)) {
        return 'Sleeping in Boarding Hall';
      }
      if ((hereRoom && hereRoom.isGaol) || (hereEst && hereEst.isGaol)) {
        return 'Sleeping in Town Jail';
      }
      if (cur.isIndoors && cur.roomId > 0 && this.homeRoomId > 0 && this.isInMyEstate && this.isInMyEstate(world, cur.roomId)) {
        if (hereRoom && hereRoom.role === 'bedchamber' && inBed) return 'Sleeping in bedroom';
        return inBed ? 'Sleeping in straw bed' : 'Sleeping at home';
      }
      if (cur.isIndoors) {
        return 'Sleeping indoors';
      }
    }
    return (this.hasControlledFireNear && this.hasControlledFireNear(world, 3))
      ? 'Resting quietly by night fire'
      : 'Resting quietly under the stars';
  },

  stepNightSleep(world, npcs, log) {
    const T = Sim.CONFIG.TILES;
    if (this.isExiled || this.fleeTarget || /Retreating to Outlands/.test(this.action || '')) return false;
    if (this.isCommonfolk && world.getAssignedBoardingHall) {
      if (this.onCd(Sim.CD.LODGING_EXIT, world.tickCount) && this.hunger <= 26 &&
          Sim.NPCHelpers.countEdibleFood(this.inventory) === 0) {
        return false;
      }
      const hall = world.getAssignedBoardingHall(this, npcs);
      if (hall && !world.isBoardingHallBurning(hall.estateId)) {
        const curT = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
        const inHallRoom = Boolean(curT && curT.isIndoors && curT.roomId === hall.roomId);
        const cheb = Math.max(Math.abs(hall.stairsX - this.x), Math.abs(hall.stairsY - this.y));
        if ((inHallRoom && cheb <= 1) || (this.x === hall.stairsX && this.y === hall.stairsY)) {
          return this.enterBoardingLodging(world, hall);
        }
        if (this.moveToward(world, hall.stairsX, hall.stairsY)) {
          this.action = 'Heading to Boarding Loft';
          return true;
        }
        if (inHallRoom) {
          return this.enterBoardingLodging(world, hall);
        }
        this.extendCd(Sim.CD.LODGING_EXIT, world.tickCount + 30);
      }
      return false;
    }
    if (this.homeRoomId <= 0) {
      if ((this.isExiled || this.calling === 'Drifter') && this.tryIllicitSquat) {
        return this.tryIllicitSquat(world, npcs, log);
      }
      return false;
    }
    const myEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    const sleepDest = this.findHomeTile(world, 'sleep');
    if (!sleepDest) {
      if (!this.hasTrait('bloodthirsty') && myEstId > 0 && world.estateHasUnburiedCorpse &&
          world.estateHasUnburiedCorpse(myEstId) && this.seekAlternateShelterFromCorpse) {
        return this.seekAlternateShelterFromCorpse(world, npcs, log, true);
      }
      return false;
    }

    const cur = world.grid[this.y][this.x];
    const inMyEstateFloor = cur.isIndoors && !Sim.isAnyDoorTile(cur.type) && this.isInMyEstate(world, cur.roomId);

    // Bank the indoor hearth before heading to the bedchamber if fuel is getting low
    if (inMyEstateFloor && this.inventory.wood >= 1) {
      const homeHearth = this.findNearestReachableTile(world, T.HEARTH, 9, (t) => this.isInMyEstate(world, t.roomId));
      if (homeHearth) {
        const ht = world.grid[homeHearth.y][homeHearth.x];
        if (ht.fuel < 70) {
          const d = Math.abs(homeHearth.x - this.x) + Math.abs(homeHearth.y - this.y);
          const sameHRm = !this.isInSameIndoorRoomAs || this.isInSameIndoorRoomAs(world, homeHearth.x, homeHearth.y);
          if (d <= 1 && sameHRm) {
            this.inventory.wood--;
            ht.fuel += 135;
            ht.temp = 240;
            this.action = 'Banking hearth for the night';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, homeHearth.x, homeHearth.y)) {
            this.action = 'Heading to bank hearth';
            return true;
          }
        }
      }
    }

    // Walk all the way onto our claimed BED (or clear plain interior floor tile — NEVER sleep on doors, workstations, hearths, or chests!)
    const curIsValidSleepTile = Boolean(
      cur && cur.isIndoors && this.isInMyEstate(world, cur.roomId) &&
      !(Sim.isForbiddenSleepTile && Sim.isForbiddenSleepTile(cur.type)) &&
      !this.blocksAnyDoorway(world, this.x, this.y) &&
      (cur.type === T.BED || cur.type === T.WOOD_FLOOR || cur.type === T.STONE_FLOOR ||
       cur.type === T.DIRT || cur.type === T.GRASS || cur.type === T.ASH)
    );
    const arrivedAtBed = (this.x === sleepDest.x && this.y === sleepDest.y && curIsValidSleepTile) ||
                         (!sleepDest.isBed && curIsValidSleepTile);
    if (!inMyEstateFloor || !arrivedAtBed) {
      if (sleepDest.isBed && this.onCd(Sim.CD.TASK_HYST, world.tickCount) &&
          (this._taskHystTag === 'cure_fish' || this._taskHystTag === 'seed_ledger' || this._taskHystTag === 'bloomery_stage') &&
          this.warmth > 28 && this.hunger > 25) {
        return false;
      }
      if (this.moveToward(world, sleepDest.x, sleepDest.y)) {
        if (sleepDest.isBed) {
          this.setCd(Sim.CD.TASK_HYST, world.tickCount + 55);
          this._taskHystTag = 'bedchamber';
        }
        this.action = sleepDest.isBed ? 'Heading to bedroom' : 'Heading home to sleep';
        return true;
      }
      if (!curIsValidSleepTile) return false;
    }

    const inBed = cur.type === T.BED;
    this.isSleeping = true;
    this.action = this.getSleepLocationLabel(world, cur, inBed);
    if (Math.random() < 0.004) {
      this.say('zzz...', 'thought', false);
    }
    this.moveCooldown = 8;
    return true;
  },

  findAdjacentGrassToFire(world, fx, fy) {
    const T = Sim.CONFIG.TILES;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const tx = fx + dx;
        const ty = fy + dy;
        if (world.inBounds(tx, ty) && world.grid[ty][tx].type === T.GRASS && !world.grid[ty][tx].onFire) {
          return { x: tx, y: ty };
        }
      }
    }
    return null;
  },

  findAccessibleApothecaryShelf(world, itemKey, maxRad = 48) {
    if (!world || !world.getRegistryForTile) return null;
    const T = Sim.CONFIG.TILES;
    const reg = world.getRegistryForTile(T.APOTHECARY_SHELF);
    if (!reg || reg.length === 0) return null;
    let best = null;
    let bestD = maxRad + 1;
    const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    for (let i = 0; i < reg.length; i++) {
      const ref = reg[i];
      if (!world.inBounds(ref.x, ref.y)) continue;
      const t = world.grid[ref.y][ref.x];
      if (!t || t.type !== T.APOTHECARY_SHELF || t.onFire || !t.apothecary) continue;
      if ((t.apothecary[itemKey] || 0) <= 0) continue;
      const sEst = (t.roomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(t.roomId) : (t.alchemyEstateId || 0);
      if (myEstId > 0 && sEst > 0 && sEst !== myEstId && world._estateResCache) {
        const sr = world._estateResCache[sEst];
        if (sr && sr.feudEstateIds && sr.feudEstateIds.indexOf(myEstId) !== -1) continue;
      }
      const d = Math.abs(ref.x - this.x) + Math.abs(ref.y - this.y);
      if (d < bestD && !this.isTargetBlacklisted(world, ref.x, ref.y)) {
        bestD = d;
        best = { x: ref.x, y: ref.y, tile: t };
      }
    }
    return best;
  },

  recordAlchemyLedgerOutcome(world, fieldKey) {
    if (!world || !world.getRegistryForTile) return;
    const lReg = world.getRegistryForTile(Sim.CONFIG.TILES.ALCHEMY_LEDGER);
    if (!lReg || lReg.length === 0) return;
    const lt = world.inBounds(lReg[0].x, lReg[0].y) ? world.grid[lReg[0].y][lReg[0].x] : null;
    if (lt && lt.alchemyStats) {
      lt.alchemyStats[fieldKey] = (lt.alchemyStats[fieldKey] || 0) + 1;
    }
  },

  hasNearbyWoundedPatient(world, npcs) {
    if (!world || !npcs) return false;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isExiled) continue;
      const maxH = o.maxHp || 100;
      if (o.hp >= maxH * 0.85) continue;
      if (this.getTrust && this.getTrust(o.id) < -0.25) continue;
      if (Math.abs(o.x - this.x) + Math.abs(o.y - this.y) <= 18) return true;
    }
    return false;
  },

  tryUseOrDrawRemedy(world, npcs, log = null) {
    if (!world || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.isSleeping) return false;
    const maxH = this.maxHp || 100;
    const curTile = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    const drawFromShelf = (itemKey, label, maxRad) => {
      const findShelfStandTile = (shelf) => {
        if (!shelf || !world.inBounds(shelf.x, shelf.y)) return null;
        const sRmId = (shelf.tile && shelf.tile.isIndoors && shelf.tile.roomId > 0) ? shelf.tile.roomId : 0;
        let best = null;
        let bestSameRm = false;
        let bestD = 999999;
        for (let r = 1; r <= 2; r++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              const ax = shelf.x + dx;
              const ay = shelf.y + dy;
              if (!world.inBounds(ax, ay)) continue;
              const at = world.grid[ay][ax];
              if (!at || at.onFire || at.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(ax, ay))) continue;
              if (!world.isTileWalkable(at) || !this.isPassableForPath(at)) continue;
              const sameRm = Boolean(sRmId > 0 && at.isIndoors && at.roomId === sRmId);
              if (r === 2 && !sameRm && sRmId > 0) continue;
              const d = Math.abs(ax - this.x) + Math.abs(ay - this.y);
              if ((sameRm && !bestSameRm) || (sameRm === bestSameRm && d < bestD)) {
                bestSameRm = sameRm;
                bestD = d;
                best = { x: ax, y: ay };
              }
            }
          }
          if (best) return best;
        }
        return best;
      };

      const inThisFetch = this._actLockDomain === 'remedy_fetch' && world.tickCount < (this._actLockUntil || 0) && this._remedyFetchItem === itemKey;
      if (!inThisFetch) {
        if (this.onCd(Sim.CD.REMEDY_FETCH, world.tickCount)) return false;
        if (this.isLockedToOtherActivity && this.isLockedToOtherActivity('remedy_fetch', world.tickCount)) return false;
      }
      let sh = null;
      if (inThisFetch && world.inBounds(this._actLockX, this._actLockY)) {
        const lt = world.grid[this._actLockY][this._actLockX];
        if (lt && lt.type === Sim.CONFIG.TILES.APOTHECARY_SHELF && !lt.onFire && lt.apothecary && (lt.apothecary[itemKey] || 0) > 0) {
          sh = { x: this._actLockX, y: this._actLockY, tile: lt };
        } else {
          this.clearActivityLock('remedy_fetch');
          this._remedyFetchItem = '';
          this.setCd(Sim.CD.REMEDY_FETCH, world.tickCount + 180);
          return false;
        }
      }
      if (!sh) sh = this.findAccessibleApothecaryShelf(world, itemKey, maxRad);
      if (!sh || !sh.tile || !sh.tile.apothecary || (sh.tile.apothecary[itemKey] || 0) <= 0) {
        if (inThisFetch) this.clearActivityLock('remedy_fetch');
        this._remedyFetchItem = '';
        this.setCd(Sim.CD.REMEDY_FETCH, world.tickCount + 180);
        return false;
      }
      if (inThisFetch && (this._oscCount || 0) >= 2) {
        this.clearActivityLock('remedy_fetch');
        this._remedyFetchItem = '';
        this.setCd(Sim.CD.REMEDY_FETCH, world.tickCount + 180);
        return false;
      }
      const chebD = Math.max(Math.abs(sh.x - this.x), Math.abs(sh.y - this.y));
      const sameRoom = Boolean(curTile && curTile.isIndoors && sh.tile.isIndoors && curTile.roomId > 0 && curTile.roomId === sh.tile.roomId);
      const onDoorThreshold = Boolean(curTile && curTile.type && curTile.type.isDoor);
      const hasShelfLos = !world.hasLineOfSight || world.hasLineOfSight(this.x, this.y, sh.x, sh.y);
      if (chebD <= 1 || (chebD <= 2 && (sameRoom || onDoorThreshold || hasShelfLos))) {
        if (itemKey === 'frostTonic') {
          sh.tile.apothecary.frostTonic = Math.max(0, (sh.tile.apothecary.frostTonic || 0) - 1);
          if (world.stats && world.stats.storedFrostTonics > 0) world.stats.storedFrostTonics--;
          if (world.stats) world.stats.remediesUsed = (world.stats.remediesUsed || 0) + 1;
          this._frostwardUntil = world.tickCount + 600;
          this.warmth = Math.min(100, this.warmth + 14);
          this.clearActivityLock('remedy_fetch');
          this._remedyFetchItem = '';
          this.setCd(Sim.CD.REMEDY_FETCH, world.tickCount + 320);
          this.action = 'Drinking Frostward Tonic';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (this.freeCarrySpace() <= 0) {
          if (this.inventory.wood > 0) this.inventory.wood--;
          else if (this.inventory.stone > 0) this.inventory.stone--;
          else {
            this.clearActivityLock('remedy_fetch');
            this._remedyFetchItem = '';
            this.setCd(Sim.CD.REMEDY_FETCH, world.tickCount + 180);
            return false;
          }
        }
        sh.tile.apothecary[itemKey]--;
        this.inventory[itemKey] = (this.inventory[itemKey] || 0) + 1;
        this.clearActivityLock('remedy_fetch');
        this._remedyFetchItem = '';
        this.setCd(Sim.CD.REMEDY_FETCH, world.tickCount + 320);
        this.action = `Drawing ${label} from shelf`;
        this._didStationaryWork = true;
        this.moveCooldown = 2;
        return true;
      }
      const shelfStand = findShelfStandTile(sh);
      if (shelfStand && this.moveToward(world, shelfStand.x, shelfStand.y)) {
        this.setActivityLock('remedy_fetch', world.tickCount + 95, sh.x, sh.y, 'remedy_fetch');
        this._remedyFetchItem = itemKey;
        this.action = `Heading to apothecary for ${label}`;
        return true;
      }
      this.blacklistTarget(world, sh.x, sh.y, 180);
      this.clearActivityLock('remedy_fetch');
      this._remedyFetchItem = '';
      this.setCd(Sim.CD.REMEDY_FETCH, world.tickCount + 180);
      return false;
    };

    // A. Healing Poultice (+40 HP when injured <= 65% HP)
    const potencyMult = world.tickCount < (world._blueSkyPotencyUntil || 0)
      ? 2.0
      : (world.tickCount < (world._halfBloodPotencyUntil || 0) ? 1.5 : 1.0);
    if (this.hp <= maxH * 0.65 && !this.onCd(Sim.CD.POULTICE, world.tickCount)) {
      if ((this.inventory.poultice || 0) > 0) {
        this.inventory.poultice--;
        this.hp = Math.min(maxH, this.hp + 40 * potencyMult);
        if (potencyMult >= 2.0) this.anxiousTimer = Math.max(this.anxiousTimer || 0, 40);
        this.setCd(Sim.CD.POULTICE, world.tickCount + 160);
        if (world.stats) world.stats.remediesUsed = (world.stats.remediesUsed || 0) + 1;
        this.recordAlchemyLedgerOutcome(world, 'livesMended');
        this.action = 'Applying herbal poultice';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (drawFromShelf('poultice', 'poultice', 48)) return true;
    }

    // B. Calming Draught (+28 psyche when fraying <= 32 psyche)
    if ((this.psyche !== undefined ? this.psyche : 80) <= 32 && !this.onCd(Sim.CD.DRAUGHT, world.tickCount)) {
      if ((this.inventory.calmingDraught || 0) > 0) {
        this.inventory.calmingDraught--;
        this.adjustPsyche(28 * potencyMult, 'remedy');
        if (potencyMult >= 2.0) this.anxiousTimer = Math.max(this.anxiousTimer || 0, 40);
        this.setCd(Sim.CD.DRAUGHT, world.tickCount + 360);
        if (world.stats) world.stats.remediesUsed = (world.stats.remediesUsed || 0) + 1;
        this.recordAlchemyLedgerOutcome(world, 'psychesStabilized');
        this.action = 'Drinking calming draught';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (drawFromShelf('calmingDraught', 'calming draught', 40)) return true;
    }

    // C. Frostward Tonic (45% outdoor cold warmth drain reduction for ~600 ticks)
    if (world.tickCount >= (this._frostwardUntil || 0) &&
        ((world.ambientTemp < 0 && curTile && !curTile.isIndoors) || (this.warmth < 52 && world.ambientTemp < 4))) {
      if ((this.inventory.frostTonic || 0) > 0) {
        this.inventory.frostTonic--;
        this._frostwardUntil = world.tickCount + Math.round(600 * potencyMult);
        if (potencyMult >= 2.0) this.anxiousTimer = Math.max(this.anxiousTimer || 0, 40);
        this.warmth = Math.min(100, this.warmth + 14);
        if (world.stats) world.stats.remediesUsed = (world.stats.remediesUsed || 0) + 1;
        this.action = 'Drinking Frostward Tonic';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      const healingPriority = Boolean(
        (this.healTargetId > 0 && world.tickCount < (this.healLockUntil || 0)) ||
        (this.calling === 'Healer' && this.hasNearbyWoundedPatient && this.hasNearbyWoundedPatient(world, npcs))
      );
      if (!healingPriority && this.warmth >= 38 && (world.ambientTemp < 0 || world.season === 'Winter') && this.freeCarrySpace() > 0 &&
          !(this.hasActiveWatchPriority && this.hasActiveWatchPriority(world))) {
        if (drawFromShelf('frostTonic', 'Frostward Tonic', 28)) return true;
      }
    }
    return false;
  },

  clearGrassRing(world, cx, cy, r) {
    const T = Sim.CONFIG.TILES;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (world.inBounds(tx, ty) && world.grid[ty][tx].type === T.GRASS) {
          world.setTile(tx, ty, T.DIRT);
        }
      }
    }
  },

  findSpreadBerryBush(world, maxRadius = 24) {
    const T = Sim.CONFIG.TILES;
    const roster = this._npcs || [];
    const minX = Math.max(1, this.x - maxRadius);
    const maxX = Math.min(world.w - 2, this.x + maxRadius);
    const minY = Math.max(1, this.y - maxRadius);
    const maxY = Math.min(world.h - 2, this.y + maxRadius);
    let b1x = -1, b1y = -1, b1s = 999999;
    let b2x = -1, b2y = -1, b2s = 999999;
    let b3x = -1, b3y = -1, b3s = 999999;
    for (let y = minY; y <= maxY; y++) {
      const dy = Math.abs(y - this.y);
      for (let x = minX; x <= maxX; x++) {
        const dist = dy + Math.abs(x - this.x);
        if (dist > maxRadius) continue;
        const t = world.grid[y][x];
        if (!t || t.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(x, y))) continue;
        if (t.isIndoors || t.type !== T.BERRY_BUSH || t.berries <= 0 || t.onFire) continue;
        if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, x, y)) continue;
        let crowd = 0;
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (!o || o === this || !o.alive || o.isOffMap || o.inLodging) continue;
          if ((Math.abs(o.x - x) + Math.abs(o.y - y)) <= 1 || (o._targetX === x && o._targetY === y)) {
            crowd++;
            if (crowd >= 3) break;
          }
        }
        const jitter = ((x * 31 + y * 17 + this.id * 13) & 7) * 0.45;
        const score = dist + crowd * 10 + jitter;
        if (score < b1s) {
          b3x = b2x; b3y = b2y; b3s = b2s;
          b2x = b1x; b2y = b1y; b2s = b1s;
          b1x = x; b1y = y; b1s = score;
        } else if (score < b2s) {
          b3x = b2x; b3y = b2y; b3s = b2s;
          b2x = x; b2y = y; b2s = score;
        } else if (score < b3s) {
          b3x = x; b3y = y; b3s = score;
        }
      }
    }
    const cands = [[b1x, b1y], [b2x, b2y], [b3x, b3y]];
    for (let i = 0; i < 3; i++) {
      const cx = cands[i][0];
      const cy = cands[i][1];
      if (cx < 0) continue;
      if ((Math.abs(cx - this.x) + Math.abs(cy - this.y)) <= 1) return { x: cx, y: cy };
      if (this.findNextStepBFS && this.findNextStepBFS(world, cx, cy, maxRadius)) return { x: cx, y: cy };
    }
    return this.findNearestReachableTile(world, T.BERRY_BUSH, maxRadius, (tile) => !tile.isIndoors && tile.berries > 0);
  },

  seekAndHarvest(world, targetType, label, log, sameSideOnly = false, maxRadius = 24) {
    const T = Sim.CONFIG.TILES;
    const harvestTag = targetType === T.BERRY_BUSH ? 'field_harvest' : 'gather_resource';
    if ((label && this.isActionBlocked(world, label)) || this.isIntentBlocked(world, harvestTag)) return false;
    const space = this.freeCarrySpace();
    if (space <= 0) return false;

    // v1.0.5 / v1.9.0a / v3.3.0: Ignore walled-in indoor & locked-frontier resources
    const predicate = (tile, tx, ty) => !tile.isIndoors && !tile.frontierLocked &&
      (!world.isTileUnlocked || tx === undefined || world.isTileUnlocked(tx, ty)) &&
      (targetType !== T.BERRY_BUSH || tile.berries > 0) &&
      (targetType !== T.HERB_PATCH || (tile.charges || 0) > 0);
    const pos = (this.isCommonfolk && targetType === T.BERRY_BUSH)
      ? this.findSpreadBerryBush(world, maxRadius)
      : this.findNearestReachableTile(world, targetType, maxRadius, predicate);

    if (!pos) {
      if (!sameSideOnly && !this.bridgeTarget && this.inventory.wood >= 2) {
        const spot = this.findRiverBridgeSpot(world);
        if (spot) {
          this.bridgeTarget = spot;
          this.say('Resources across the river—building a bridge!', 'eureka', true);
          return true;
        }
      }
      if (targetType === T.BERRY_BUSH && this.clearTaskCommit) this.clearTaskCommit('forage_berry');
      if (this._errandDomain === 'harvest_haul') this.clearWorkErrand('harvest_haul');
      if (label && this.action === label) this.action = '';
      return false;
    }

    const dist = Math.abs(pos.x - this.x) + Math.abs(pos.y - this.y);
    if (dist <= 1) {
      const tile = world.grid[pos.y][pos.x];
      const toolDef = Sim.CONFIG.TOOLS[this.tool] || Sim.CONFIG.TOOLS.none;
      if (targetType === T.BERRY_BUSH && tile.berries > 0) {
        tile.berries--;
        this.inventory.berries += Math.min(2, space);
        if ((this.petId || 0) > 0 && world.pets && this.freeCarrySpace() > 0 && Sim.Pets) {
          const pet = Sim.Pets.getPetForNpc(world, this);
          if (pet && pet.trait === 'Absorb' && Math.abs(pet.x - this.x) + Math.abs(pet.y - this.y) <= 6 && Math.random() < 0.35) {
            this.inventory.berries = (this.inventory.berries || 0) + 1;
          }
        }
        this.moveCooldown = 3;
      } else if (targetType === T.HERB_PATCH && tile.type === T.HERB_PATCH && (tile.charges || 0) > 0) {
        tile.charges--;
        const gainedHerbs = Math.min(2, space);
        this.inventory.herbs = (this.inventory.herbs || 0) + gainedHerbs;
        if ((this.petId || 0) > 0 && world.pets && this.freeCarrySpace() > 0 && Sim.Pets) {
          const pet = Sim.Pets.getPetForNpc(world, this);
          if (pet && pet.trait === 'Absorb' && Math.abs(pet.x - this.x) + Math.abs(pet.y - this.y) <= 6 && Math.random() < 0.35) {
            this.inventory.herbs = (this.inventory.herbs || 0) + 1;
          }
        }
        if (this.freeCarrySpace() > 0) {
          const nsChance = this.geniusRole === 'Alchemist' ? 0.34 : 0.08;
          if (Math.random() < nsChance) {
            this.inventory.nightshade = (this.inventory.nightshade || 0) + 1;
          }
        }
        this.moveCooldown = 3;
      } else if (targetType === T.TREE && tile.type === T.TREE) {
        const isRaul = this.specialGuestId === 'raul_bunion';
        const woodGain = (this.calling === 'Villager' ? 3 : 2) * (isRaul ? 2 : 1);
        this.inventory.wood += Math.min(woodGain, space);
        world.setTile(pos.x, pos.y, T.GRASS);
        this.moveCooldown = isRaul ? 1 : toolDef.chopCd;
      } else if (targetType === T.STONE_NODE && tile.type === T.STONE_NODE) {
        const stoneGain = (this.calling === 'Villager' || this.calling === 'Mason') ? 2 : 1;
        this.inventory.stone += Math.min(stoneGain, space);
        const qCd = (this.hasTrait('master_mason') || this.calling === 'Mason' || this.calling === 'Villager')
          ? Math.max(2, toolDef.quarryCd - 1)
          : toolDef.quarryCd;
        this.moveCooldown = qCd;
      } else if (targetType === T.IRON_ORE && tile.type === T.IRON_ORE) {
        if ((toolDef.rank || 0) < 2) {
          if (this._errandDomain === 'harvest_haul') this.clearWorkErrand('harvest_haul');
          if (label && this.action === label) this.action = '';
          return false;
        }
        this.inventory.ore = (this.inventory.ore || 0) + Math.min(1, space);
        this.moveCooldown = toolDef.canHarvestTier2 ? 2 : 6;
      } else if (targetType === T.IRONWOOD_TREE && tile.type === T.IRONWOOD_TREE) {
        if (!toolDef.canHarvestTier2) {
          if (this._errandDomain === 'harvest_haul') this.clearWorkErrand('harvest_haul');
          if (label && this.action === label) this.action = '';
          return false;
        }
        const isRaul = this.specialGuestId === 'raul_bunion';
        this.inventory.hardwood = (this.inventory.hardwood || 0) + Math.min(isRaul ? 4 : 2, space);
        world.setTile(pos.x, pos.y, T.GRASS);
        this.moveCooldown = isRaul ? 1 : 2;
      } else if (targetType === T.GRANITE_NODE && tile.type === T.GRANITE_NODE) {
        if (!toolDef.canHarvestTier2) {
          if (this._errandDomain === 'harvest_haul') this.clearWorkErrand('harvest_haul');
          if (label && this.action === label) this.action = '';
          return false;
        }
        this.inventory.ashlar = (this.inventory.ashlar || 0) + Math.min(1, space);
        this.moveCooldown = 3;
      } else {
        if (this._errandDomain === 'harvest_haul') this.clearWorkErrand('harvest_haul');
        if (label && this.action === label) this.action = '';
        return false;
      }
      this.action = label;
      if (world.tickCount < (this.whetstoneBoostUntil || 0) && this.moveCooldown > 1) {
        this.moveCooldown = Math.max(1, this.moveCooldown - 1);
      }
      this._didStationaryWork = true;
      if (targetType === T.BERRY_BUSH && this.clearTaskCommit) {
        this.clearTaskCommit('forage_berry');
      }
      if (this.isCommonfolk && targetType === T.BERRY_BUSH &&
          (this.freeCarrySpace() <= 0 || (this.inventory.berries || 0) >= 4) &&
          this._actLockDomain === 'forage_trip') {
        this.clearActivityLock('forage_trip');
      }
      return true;
    }

    if (!this.moveAdjacentTo(world, pos.x, pos.y)) {
      this.blacklistTarget(world, pos.x, pos.y, 240);
      if (targetType === T.BERRY_BUSH && this.clearTaskCommit) this.clearTaskCommit('forage_berry');
      if (this._errandDomain === 'harvest_haul') this.clearWorkErrand('harvest_haul');
      if (this._actLockDomain === 'forage_trip') this.clearActivityLock('forage_trip');
      if (label && this.action === label) this.action = '';
      return false;
    }
    if (targetType === T.BERRY_BUSH && this.commitTaskHysteresis) {
      this.commitTaskHysteresis(world, 'forage_berry', 75, label || 'Foraging berries');
    }
    if (this.isCommonfolk && targetType === T.BERRY_BUSH) {
      this.setActivityLock('forage_trip', world.tickCount + 60);
    }
    if (!this._errandDomain || world.tickCount >= this._errandUntil) {
      this.commitWorkErrand(world, 'harvest_haul', 50);
    }
    this._activeIntentTag = harvestTag;
    this.action = label;
    return true;
  },

  tryPocketQuenchFlask(world, npcs) {
    if (!world || this.hasQuenchFlask > 0 || !world.getStoredQuenchFlaskCount) return false;
    if (this.calling !== 'Watchman' && this.geniusRole !== 'Alchemist') return false;
    if (this.isExiled || this.isImprisoned || this.inPillory || this.hunger < 45 || this.warmth < 42) return false;
    if (world.getStoredQuenchFlaskCount() <= 0) return false;

    let bestSrc = null;
    let bestDist = 99999;
    let bestIsMoot = false;
    let bestTile = null;
    const shelves = world._apothecaryShelves;
    if (shelves && shelves.length > 0) {
      for (let i = 0; i < shelves.length; i++) {
        const ref = shelves[i];
        if (!ref) continue;
        const t = world.inBounds(ref.x, ref.y) ? world.grid[ref.y][ref.x] : null;
        if (!t || t.onFire || !t.apothecary || (t.apothecary.quenchFlask || 0) <= 0) continue;
        const d = Math.abs(ref.x - this.x) + Math.abs(ref.y - this.y);
        if (d < bestDist) {
          bestDist = d;
          bestSrc = ref;
          bestIsMoot = false;
          bestTile = t;
        }
      }
    }
    if ((world.mootQuenchFlasks || 0) > 0 && world.mootHall) {
      const mx = world.mootHall.urnX >= 0 ? world.mootHall.urnX : world.mootHall.doorX;
      const my = world.mootHall.urnY >= 0 ? world.mootHall.urnY : world.mootHall.doorY;
      if (world.inBounds(mx, my)) {
        const d = Math.abs(mx - this.x) + Math.abs(my - this.y);
        if (d < bestDist) {
          bestDist = d;
          bestSrc = { x: mx, y: my };
          bestIsMoot = true;
          bestTile = null;
        }
      }
    }
    if (!bestSrc) return false;
    const chebD = Math.max(Math.abs(bestSrc.x - this.x), Math.abs(bestSrc.y - this.y));
    if (chebD <= 2) {
      if (bestIsMoot) {
        if ((world.mootQuenchFlasks || 0) <= 0) return false;
        world.mootQuenchFlasks--;
      } else if (bestTile && bestTile.apothecary && (bestTile.apothecary.quenchFlask || 0) > 0) {
        bestTile.apothecary.quenchFlask--;
      } else {
        return false;
      }
      this.hasQuenchFlask = 1;
      this.action = 'Pocketing Quench Flask';
      this._didStationaryWork = true;
      this.moveCooldown = 2;
      return true;
    }
    if (this.moveAdjacentTo(world, bestSrc.x, bestSrc.y) || this.moveToward(world, bestSrc.x, bestSrc.y)) {
      this.action = 'Fetching Quench Flask';
      return true;
    }
    return false;
  },

  // v3.4.2: Resolve nearest cool walkable stand tile around a burning or solid water/fire tile (avoids goal_solid)
  findFireStandTileNear(world, tx, ty, maxStandDist = 2) {
    if (!world || !world.inBounds(tx, ty)) return null;
    const T = Sim.CONFIG.TILES;
    let bestX = -1;
    let bestY = -1;
    let bestD = 999999;
    const maxR = Math.max(1, maxStandDist | 0);
    for (let dy = -maxR; dy <= maxR; dy++) {
      const ny = ty + dy;
      if (ny < 0 || ny >= world.h) continue;
      for (let dx = -maxR; dx <= maxR; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = tx + dx;
        if (nx < 0 || nx >= world.w) continue;
        const nt = world.grid[ny][nx];
        if (!nt || nt.onFire || nt.temp >= 85 || nt.type === T.CAMPFIRE) continue;
        if (nt.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(nx, ny))) continue;
        if (!world.isTileWalkable(nt) || !this.isPassableForPath(nt)) continue;
        const d = Math.abs(nx - this.x) + Math.abs(ny - this.y);
        if (d < bestD) {
          bestD = d;
          bestX = nx;
          bestY = ny;
        }
      }
    }
    return bestX >= 0 ? { x: bestX, y: bestY } : null;
  },

  tryDouseNearbyFire(world, npcs = null, log = null) {
    if (!world || this.isExiled) return false;
    const nowTick = world.tickCount || 0;
    const clearBucketHaul = (setCooldown) => {
      this.hasWaterBucket = 0;
      this._bucketHaulStallStartTick = 0;
      this._bucketHaulLastTick = 0;
      this._bucketHaulLastX = -1;
      this._bucketHaulLastY = -1;
      if (this.action === 'Hauling bucket to river for fire' ||
          this.action === 'Hauling bucket to Town Well for fire' ||
          this.action === 'Rushing water bucket to fire!') {
        this.action = '';
      }
      if (setCooldown) {
        this._bucketHaulCooldownUntil = nowTick + 180;
      }
    };
    const checkBucketHaulStall = () => {
      const continuing = (nowTick - (this._bucketHaulLastTick || -999)) <= 20;
      if (!continuing || this.x !== this._bucketHaulLastX || this.y !== this._bucketHaulLastY) {
        this._bucketHaulLastX = this.x;
        this._bucketHaulLastY = this.y;
        this._bucketHaulStallStartTick = nowTick;
      }
      this._bucketHaulLastTick = nowTick;
      if (nowTick - (this._bucketHaulStallStartTick || nowTick) >= 150) {
        clearBucketHaul(true);
        return true;
      }
      return false;
    };
    if (!world.activeBlazes || world.activeBlazes.length === 0) {
      if (this.hasWaterBucket ||
          this.action === 'Hauling bucket to river for fire' ||
          this.action === 'Hauling bucket to Town Well for fire' ||
          this.action === 'Rushing water bucket to fire!') {
        clearBucketHaul(false);
      }
      return false;
    }
    const cur = world.grid[this.y] && world.grid[this.y][this.x];
    if (!cur || cur.onFire || cur.temp >= 85) return false;

    const T = Sim.CONFIG.TILES;
    const findNearestBurningTile = (maxRange) => {
      let bestX = -1, bestY = -1, bestD = maxRange + 1;
      const blazes = world.activeBlazes;
      for (let bi = 0; bi < blazes.length; bi++) {
        const b = blazes[bi];
        if (!b) continue;
        const ax = b.lastX >= 0 ? b.lastX : b.originX;
        const ay = b.lastY >= 0 ? b.lastY : b.originY;
        const roughD = Math.abs(ax - this.x) + Math.abs(ay - this.y);
        if (roughD > maxRange + 6) continue;
        for (let dy = -5; dy <= 5; dy++) {
          const fy = ay + dy;
          if (fy < 0 || fy >= world.h) continue;
          for (let dx = -5; dx <= 5; dx++) {
            const fx = ax + dx;
            if (fx < 0 || fx >= world.w) continue;
            const ft = world.grid[fy][fx];
            if (ft.onFire && !ft.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(fx, fy))) {
              const d = Math.abs(fx - this.x) + Math.abs(fy - this.y);
              if (d < bestD) { bestD = d; bestX = fx; bestY = fy; }
            }
          }
        }
      }
      return bestX >= 0 ? { x: bestX, y: bestY, dist: bestD } : null;
    };

    // v2.8.2 Mode 1: Quench Flask 3x3 throw from safe range (Alchemist & Watchman)
    const isFlaskResponder = this.calling === 'Watchman' || this.geniusRole === 'Alchemist';
    if (isFlaskResponder && this.hasQuenchFlask > 0 && world.quenchAreaWithFlask) {
      const target = findNearestBurningTile(56);
      if (target) {
        const chebD = Math.max(Math.abs(target.x - this.x), Math.abs(target.y - this.y));
        if (chebD <= 3) {
          const doused = world.quenchAreaWithFlask(target.x, target.y, this, log);
          this.hasQuenchFlask = 0;
          this.action = 'Hurled Quench Flask!';
          this._didStationaryWork = true;
          this.say('Quench flask away!', 'danger', true);
          this.moveCooldown = 3;
          return doused > 0 || true;
        }
        // Sprint toward a cool walkable stand-off tile within throwing range (never path into burning solid crates/walls!)
        const stand = this.findFireStandTileNear(world, target.x, target.y, 2) || this.findFireStandTileNear(world, target.x, target.y, 3);
        if (stand && this.moveToward(world, stand.x, stand.y)) {
          this.action = 'Sprinting to quench fire!';
          return true;
        }
      }
    }

    // v2.8.2 Mode 2: Watchman low-tech bucket fallback (river water -> 1 tile at a time)
    if ((this.calling === 'Watchman' || this.specialGuestId === 'lark_dent') && this.hasQuenchFlask === 0 && world.douseTileWithBucket &&
        nowTick >= (this._bucketHaulCooldownUntil || 0)) {
      const target = findNearestBurningTile(44);
      if (!target) {
        if (this.hasWaterBucket ||
            this.action === 'Hauling bucket to river for fire' ||
            this.action === 'Hauling bucket to Town Well for fire' ||
            this.action === 'Rushing water bucket to fire!') {
          clearBucketHaul(false);
        }
      } else {
        if (this.hasWaterBucket === 0) {
          if (world.getStoredQuenchFlaskCount && world.getStoredQuenchFlaskCount() > 0 &&
              this.tryPocketQuenchFlask && this.tryPocketQuenchFlask(world, npcs)) {
            return true;
          }
          const well = (world._townWells && world._townWells.length > 0)
            ? this.findNearestReachableTile(world, T.TOWN_WELL, 40)
            : null;
          const river = this.findNearestReachableTile(world, T.WATER, 40);
          let water = river;
          let usingWell = false;
          if (well && (!river || (Math.abs(well.x - this.x) + Math.abs(well.y - this.y)) <= (Math.abs(river.x - this.x) + Math.abs(river.y - this.y)))) {
            water = well;
            usingWell = true;
          }
          if (water) {
            const wd = Math.max(Math.abs(water.x - this.x), Math.abs(water.y - this.y));
            if (wd <= 1) {
              this.hasWaterBucket = 1;
              this._bucketHaulStallStartTick = nowTick;
              this._bucketHaulLastTick = nowTick;
              this._bucketHaulLastX = this.x;
              this._bucketHaulLastY = this.y;
              this.action = usingWell ? 'Filling fire bucket at Town Well' : 'Filling fire bucket at river';
              this._didStationaryWork = true;
              this.moveCooldown = 2;
              return true;
            }
            if (checkBucketHaulStall()) return false;
            const wStand = this.findFireStandTileNear(world, water.x, water.y, 1);
            if (wStand && this.moveToward(world, wStand.x, wStand.y)) {
              this.action = usingWell ? 'Hauling bucket to Town Well for fire' : 'Hauling bucket to river for fire';
              return true;
            }
          }
        } else {
          const chebD = Math.max(Math.abs(target.x - this.x), Math.abs(target.y - this.y));
          if (chebD <= 2) {
            world.douseTileWithBucket(target.x, target.y, this, log);
            this.hasWaterBucket = 0;
            this._bucketHaulStallStartTick = 0;
            this._bucketHaulLastTick = 0;
            this._bucketHaulLastX = -1;
            this._bucketHaulLastY = -1;
            this.action = 'Dousing fire with water bucket!';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (checkBucketHaulStall()) return false;
          const bStand = this.findFireStandTileNear(world, target.x, target.y, 2);
          if (bStand && this.moveToward(world, bStand.x, bStand.y)) {
            this.action = 'Rushing water bucket to fire!';
            return true;
          }
        }
      }
    }

    if (cur.temp >= 55 || this.hp < 65) return false;

    const countAdjFlames = (cx, cy) => {
      let c = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= world.h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx >= 0 && nx < world.w && world.grid[ny][nx].onFire) c++;
        }
      }
      return c;
    };

    // Mode 3: If already standing orthogonally adjacent on cool ground (<55C) to an isolated spark (<=1 burning neighbor), stomp it out safely!
    for (let i = 0; i < 4; i++) {
      const fx = this.x + DIRS_4[i][0];
      const fy = this.y + DIRS_4[i][1];
      if (!world.inBounds(fx, fy)) continue;
      const ft = world.grid[fy][fx];
      if (!ft.onFire) continue;
      if (countAdjFlames(fx, fy) > 1) continue; // Too intense — don't linger beside a multi-tile firefront!
      const b = (ft.blazeId > 0 && world.getBlazeById) ? world.getBlazeById(ft.blazeId) : null;
      if (b) {
        b.extinguishedByVillagers = true;
        b.lastX = fx;
        b.lastY = fy;
      }
      const wasBurningGrass = (ft.type === T.GRASS);
      const wasRackOrCrate = (ft.type === T.DRYING_RACK || ft.type === T.WOOD_CRATE);
      ft.lastBlazeId = ft.blazeId;
      ft.lastBlazeTick = world.tickCount;
      ft.blazeId = 0;
      ft.onFire = false;
      if (world.fireSmolderGrid) world.fireSmolderGrid[fy * world.w + fx] = 0;
      const stompEmberCd = (Sim.CONFIG && Sim.CONFIG.EMBER_IGNITION_COOLDOWN) || 660;
      if (world.fireDampGrid && world.fireDampGrid[fy * world.w + fx] < stompEmberCd) {
        world.fireDampGrid[fy * world.w + fx] = stompEmberCd;
      }
      ft.temp = Math.min(ft.temp, 45);
      if (wasBurningGrass) {
        const nextTemp = ft.temp;
        const nextMoist = ft.moisture;
        world.setTile(fx, fy, T.DIRT, null, null, true);
        world.grid[fy][fx].temp = nextTemp;
        world.grid[fy][fx].moisture = nextMoist;
      }
      let snuffedUnsafeFire = false;
      if (ft.type === T.WOOD_DOOR || ft.type === T.WOOD_WALL || ft.type === T.HARDWOOD_WALL) {
        for (let dy = -1; dy <= 1; dy++) {
          const ny = fy + dy;
          if (ny < 0 || ny >= world.h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = fx + dx;
            if (nx < 0 || nx >= world.w) continue;
            const nt = world.grid[ny][nx];
            if (nt && nt.type === T.CAMPFIRE && !nt.isIndoors) {
              world.setTile(nx, ny, T.ASH, null, null, false);
              snuffedUnsafeFire = true;
            }
          }
        }
      } else if (wasRackOrCrate) {
        let litCampCount = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const ny = fy + dy;
          if (ny < 0 || ny >= world.h) continue;
          for (let dx = -2; dx <= 2; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = fx + dx;
            if (nx < 0 || nx >= world.w) continue;
            const nt = world.grid[ny][nx];
            if (nt && nt.type === T.CAMPFIRE && !nt.isIndoors && nt.fuel > 0) {
              litCampCount++;
              if (litCampCount >= 2) {
                world.setTile(nx, ny, T.ASH, null, null, false);
                snuffedUnsafeFire = true;
              }
            }
          }
        }
      }
      this.action = 'Beating out flames!';
      this._didStationaryWork = true;
      if (this.thoughtCooldown <= 0) {
        this.say(
          snuffedUnsafeFire
            ? 'Snuffed that unsafe campfire beside the doorway!'
            : 'Smothered that spark before it caught the roof!',
          'danger',
          false,
          snuffedUnsafeFire
            ? 'Snuffed an unsafe outdoor campfire beside a wooden structure!'
            : 'Beat out encroaching wildfire flames!'
        );
      }
      this.moveCooldown = 3;
      return true;
    }

    // 2. Watchman or homeowner within 4 tiles of an isolated spark on an Estate lot (ONLY if a cool <45C approach tile with 1 flame exists!)
    if (this.calling !== 'Watchman' && this.homeRoomId <= 0) return false;
    for (let dy = -4; dy <= 4; dy++) {
      const fy = this.y + dy;
      if (fy < 1 || fy >= world.h - 1) continue;
      for (let dx = -4; dx <= 4; dx++) {
        const fx = this.x + dx;
        if (fx < 1 || fx >= world.w - 1) continue;
        const ft = world.grid[fy][fx];
        if (!ft.onFire) continue;
        if (world.getLotEstateAt(fx, fy) <= 0 && world.wallBordersIndoorRoom(fx, fy) <= 0) continue;
        if (countAdjFlames(fx, fy) > 0) continue; // Strictly isolated 1-tile spark only!
        for (let i = 0; i < 4; i++) {
          const sx = fx + DIRS_4[i][0];
          const sy = fy + DIRS_4[i][1];
          if (!world.inBounds(sx, sy)) continue;
          const st = world.grid[sy][sx];
          if (st.onFire || st.temp >= 45 || !this.isPassableForPath(st) || countAdjFlames(sx, sy) > 1) continue;
          if (this.moveToward(world, sx, sy)) {
            this.action = 'Rushing to beat out flames!';
            return true;
          }
        }
      }
    }
    return false;
  },

  tryHealWounded(world, npcs, log) {
    let patient = null;
    const myRemedyFetch = Boolean(this.hasActiveRemedyFetch && this.hasActiveRemedyFetch(world));

    // v1.1.6 + v1.2.1: Lock healTargetId once chosen until patient reaches >= 90% HP, dies, enters combat/gaol/outlands, or 120 ticks elapse!
    if (this.healTargetId > 0 && world.tickCount < (this.healLockUntil || 0)) {
      const locked = npcs[this.healTargetId - 1];
      const maxLH = locked ? (locked.maxHp || 100) : 100;
      if (locked && locked.alive && !locked.isOffMapOrOut(world) && !locked.isCondemned &&
          (!locked.isImprisoned || world.gaol) &&
          (!locked.isExiled || this.isExiled) &&
          locked.combatTargetId <= 0 && !locked.fleeTarget &&
          locked.hp < maxLH * 0.90 &&
          (Math.abs(locked.x - this.x) + Math.abs(locked.y - this.y)) <= 26) {
        patient = locked;
      } else {
        this.healTargetId = 0;
        this.healLockUntil = 0;
      }
    } else if (this.healTargetId > 0) {
      this.healTargetId = 0;
      this.healLockUntil = 0;
    }

    if (!patient) {
      const busyWithBuild = this.hasActiveWorkErrand(world) || Boolean(this.homeProject);
      let bestScore = -999;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isCondemned) continue;
        // v1.2.2 Gaol-Bar Triage: Healers may tend injured Stone Gaol prisoners through the iron bars / cell door
        if (o.isImprisoned && (!world.gaol || this.calling !== 'Healer' || o.hp >= (o.maxHp || 100) * 0.75)) continue;
        if (o.isExiled && !this.isExiled) continue;
        if (this.isTargetBlacklisted(world, o.x, o.y)) continue;
        if (o.combatTargetId > 0 || o.fleeTarget) continue;
        // During normal sleep hours, only wake up/interrupt sleep for urgent (< 55% HP) injuries!
        const maxH = o.maxHp || 100;
        if (myRemedyFetch && o.hp > 25) continue;
        const hpCut = busyWithBuild ? 0.45 : (this.isSleepHour(world) && !this.hasDutyEmergencyOverride(world, npcs) ? 0.55 : 0.90);
        if (o.hp >= maxH * hpCut) continue;
        const tr = this.getTrust(o.id);
        if (tr < -0.25) continue;
        const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
        if (d > 18) continue;
        const swornPartnerBonus = (o.id === this.partnerId && this.bondStage === 3) ? 45 : 0;
        const score = (maxH - o.hp) + tr * 15 + swornPartnerBonus - d;
        if (score > bestScore) {
          bestScore = score;
          patient = o;
        }
      }
      if (patient) {
        this.healTargetId = patient.id;
        this.healLockUntil = world.tickCount + 120;
        if (this.clearActivityLock) this.clearActivityLock('remedy_fetch');
        this._remedyFetchItem = '';
        if (busyWithBuild) this.clearWorkErrand();
      }
    }
    if (!patient) return false;

    // v1.2.2: Imprisoned patients are bound through the IRON_BAR_WALL / CELL_DOOR from an adjacent exterior stand tile (dist <= 1)
    if (patient.isImprisoned && world.gaol) {
      const g = world.gaol;
      const atBars = (world.inBounds(g.barX, g.barY) && Math.abs(this.x - g.barX) + Math.abs(this.y - g.barY) <= 1) ||
                     (world.inBounds(g.doorX, g.doorY) && Math.abs(this.x - g.doorX) + Math.abs(this.y - g.doorY) <= 1);
      if (!atBars) {
        const stand = this.findGaolBarsStandSpot ? this.findGaolBarsStandSpot(world) : null;
        if (!stand || !this.moveToward(world, stand.x, stand.y)) {
          this.healTargetId = 0;
          this.healLockUntil = 0;
          return false;
        }
        this.action = `Hurrying to tend ${patient.name}'s wounds at the jail bars`;
        return true;
      }
      const maxHG = patient.maxHp || 100;
      patient.hp = Math.min(maxHG, patient.hp + 18);
      if (patient.hp >= maxHG * 0.90) {
        this.healTargetId = 0;
        this.healLockUntil = 0;
      }
      patient.adjustTrust(this.id, 0.28);
      patient.jailRehabBonus = Math.min(0.38, (patient.jailRehabBonus || 0) + 0.03);
      this.action = `Binding ${patient.name}'s wounds through the jail bars`;
      this._didStationaryWork = true;
      if (this.thoughtCooldown <= 0) {
        this.say(`Hold still at the bars, ${patient.name}—let me dress that wound.`, 'social', true, 'Healed a prisoner through the jail bars!');
      }
      this.moveCooldown = 5;
      return true;
    }

    const d = Math.abs(patient.x - this.x) + Math.abs(patient.y - this.y);
    if (d > 1) {
      if (!this.moveAdjacentTo(world, patient.x, patient.y)) {
        this.blacklistTarget(world, patient.x, patient.y, 160);
        this.healTargetId = 0;
        this.healLockUntil = 0;
        return false;
      }
      this.action = `Hurrying to tend ${patient.name}'s wounds`;
      return true;
    }

    const maxH = patient.maxHp || 100;
    let usedPoultice = false;
    if ((this.calling === 'Healer' || this.geniusRole === 'Alchemist') && (this.inventory.poultice || 0) > 0) {
      this.inventory.poultice--;
      usedPoultice = true;
    } else if (this.calling === 'Healer' || this.geniusRole === 'Alchemist') {
      const sh = world.getRegistryForTile ? world.getRegistryForTile(Sim.CONFIG.TILES.APOTHECARY_SHELF) : null;
      if (sh) {
        for (let si = 0; si < sh.length; si++) {
          const ref = sh[si];
          if (Math.abs(ref.x - this.x) + Math.abs(ref.y - this.y) <= 2) {
            const st = world.grid[ref.y] && world.grid[ref.y][ref.x];
            if (st && st.apothecary && (st.apothecary.poultice || 0) > 0) {
              st.apothecary.poultice--;
              usedPoultice = true;
              break;
            }
          }
        }
      }
    }
    const healAmt = usedPoultice ? 40 : 22;
    patient.hp = Math.min(maxH, patient.hp + healAmt);
    if (usedPoultice) {
      if (world.stats) world.stats.remediesUsed = (world.stats.remediesUsed || 0) + 1;
      const lReg = world.getRegistryForTile ? world.getRegistryForTile(Sim.CONFIG.TILES.ALCHEMY_LEDGER) : null;
      if (lReg && lReg.length > 0) {
        const lt = world.grid[lReg[0].y] && world.grid[lReg[0].y][lReg[0].x];
        if (lt && lt.alchemyStats) lt.alchemyStats.livesMended = (lt.alchemyStats.livesMended || 0) + 1;
      }
    }
    if (patient.hp >= maxH * 0.90) {
      this.healTargetId = 0;
      this.healLockUntil = 0;
    }
    patient.adjustTrust(this.id, usedPoultice ? 0.34 : 0.25);
    this.adjustTrust(patient.id, 0.14);
    this.action = usedPoultice ? `Applying poultice to ${patient.name}` : `Binding ${patient.name}'s wounds`;
    this._didStationaryWork = true;
    this.say(usedPoultice ? `Hold still, ${patient.name}—this herbal poultice will knit that clean.` : `Hold still, ${patient.name}—binding that wound.`, 'social', true, 'Healed a wounded villager!');
    patient.say(`Bless you, ${this.name}.`, 'social', true);
    this.startConvoLink(patient, 38, 'social');
    this.moveCooldown = 5;
    return true;
  },

  // v1.1.8: Prevent Total Deforestation — Grove Tenders actively replant timber saplings whenever valley trees drop below 90!
  tryPlantTimberSapling(world, log) {
    if (!world || world.season === 'Winter' || !world.trySeedTimberTree) return false;
    if ((world.stats.treeCount || 0) >= 90) return false;
    if (this.isIntentBlocked(world, 'plant_sapling') || this.isActionBlocked(world, 'Planting timber sapling')) return false;
    const T = Sim.CONFIG.TILES;

    let bestSpot = null;
    let bestScore = -9999;
    const minY = Math.max(2, this.y - 14);
    const maxY = Math.min(world.h - 3, this.y + 14);
    const minX = Math.max(2, this.x - 14);
    const maxX = Math.min(world.w - 3, this.x + 14);

    for (let y = minY; y <= maxY; y++) {
      const rOff = y * world.w;
      for (let x = minX; x <= maxX; x++) {
        if (x === this.x && y === this.y) continue;
        const idx = rOff + x;
        if (world.roadGrid && world.roadGrid[idx] > 0) continue;
        if (world.lotEstateGrid && world.lotEstateGrid[idx] > 0) continue;
        const t = world.grid[y][x];
        if (t.isIndoors || t.onFire || t.temp > 35 || t.traffic > 0.35) continue;
        if (t.type !== T.GRASS && t.type !== T.DIRT && t.type !== T.ASH) continue;
        if (this.blocksAnyDoorway(world, x, y) || this.isTargetBlacklisted(world, x, y)) continue;

        let blockedNear = false;
        for (let dy = -2; dy <= 2 && !blockedNear; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nt = world.grid[y + dy][x + dx].type;
            if (nt === T.TREE || nt === T.IRONWOOD_TREE || Sim.isWallTile(nt) || Sim.isAnyDoorTile(nt) ||
                nt === T.CAMPFIRE || nt === T.HEARTH || nt.isStorage) {
              blockedNear = true;
              break;
            }
          }
        }
        if (blockedNear) continue;

        const d = Math.abs(x - this.x) + Math.abs(y - this.y);
        const stumpBonus = t.hadTreeStump ? 12 : 0;
        const sc = stumpBonus + t.moisture * 10 - d * 0.8;
        if (sc > bestScore) {
          bestScore = sc;
          bestSpot = { x, y, dist: d };
        }
      }
    }

    if (!bestSpot) return false;
    if (bestSpot.dist <= 1) {
      if (world.trySeedTimberTree(bestSpot.x, bestSpot.y, 2)) {
        this._specialCd = (world.stats.treeCount || 0) < 35 ? 95 : 165;
        this.action = 'Planting timber sapling';
        this._didStationaryWork = true;
        if (Math.random() < 0.30) {
          this.say('Planted a young timber sapling so our woods never die out!', 'eureka', false, 'Planted a timber sapling!');
        }
        if (typeof log === 'function' && (world.stats.treeCount || 0) <= 25) {
          log(`${this.name} (${this.getRoleLabel()}) planted a fresh timber sapling at (${bestSpot.x},${bestSpot.y}) to restore the depleted woods!`, 'build', { pos: [bestSpot.x, bestSpot.y], npcId: this.id });
        }
        this.moveCooldown = 4;
        return true;
      }
      return false;
    }

    if (!this.moveAdjacentTo(world, bestSpot.x, bestSpot.y)) {
      this.blacklistTarget(world, bestSpot.x, bestSpot.y, 160);
      return false;
    }
    this._activeIntentTag = 'plant_sapling';
    this.action = 'Planting timber sapling';
    return true;
  },

  tryPlantBerryGrove(world, log) {
    if (world.season === 'Winter') return false;
    const lowTimber = (world.stats.treeCount || 0) < 90;
    const bushesFull = world.stats.bushCount >= (Sim.CONFIG.MAX_BUSHES || 110);
    if (lowTimber && ((world.stats.treeCount || 0) < 60 || bushesFull || Math.random() < 0.60)) {
      if (this.tryPlantTimberSapling(world, log)) return true;
    }
    if (bushesFull || this.isIntentBlocked(world, 'plant_grove')) return false;
    const T = Sim.CONFIG.TILES;

    // Look for fertile soil (GRASS, DIRT, or nutrient-rich ASH) with good moisture near river/camp
    let bestSpot = null;
    let bestD = 999;
    const minY = Math.max(2, this.y - 10);
    const maxY = Math.min(world.h - 3, this.y + 10);
    const minX = Math.max(2, this.x - 10);
    const maxX = Math.min(world.w - 3, this.x + 10);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const t = world.grid[y][x];
        if (t.isIndoors || t.onFire || t.moisture < 0.28 || t.traffic > 0.30) continue;
        if (t.type !== T.GRASS && t.type !== T.DIRT && t.type !== T.ASH) continue;
        if (world.isTileInCultivatorPlotZone && world.isTileInCultivatorPlotZone(x, y, 1)) continue;
        if (this.blocksAnyDoorway(world, x, y)) continue;
        // Prefer fertile water-edge proximity (within 6 tiles of water)
        if (world.isNearWater && !world.isNearWater(x, y, 6) && t.type !== T.ASH) continue;

        let bushNear = false;
        for (let dy = -2; dy <= 2 && !bushNear; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (world.grid[y + dy][x + dx].type === T.BERRY_BUSH) { bushNear = true; break; }
          }
        }
        if (bushNear) continue;

        const d = Math.abs(x - this.x) + Math.abs(y - this.y);
        if (d > 0 && d < bestD) {
          bestD = d;
          bestSpot = { x, y };
        }
      }
    }

    if (!bestSpot) return false;
    if (bestD <= 1) {
      if (world.trySeedBerryBush(bestSpot.x, bestSpot.y, true, 2)) {
        this._specialCd = 220;
        this.action = 'Planted new berry bush!';
        this._didStationaryWork = true;
        if (Math.random() < 0.25) {
          this.say('Tilled a fertile berry shoot near the water!', 'eureka', false, 'Planted a new berry bush!');
        }
        this.moveCooldown = 4;
        return true;
      }
      return false;
    }
    if (!this.moveAdjacentTo(world, bestSpot.x, bestSpot.y)) return false;
    this._activeIntentTag = 'plant_grove';
    this.action = 'Tending berry grove soil';
    return true;
  },

  // v1.1.7b: Watchman & Hearth Priest Night Rounds (18:00-06:00, 0 wood/fuel cost) — re-light culprit-snuffed or rain-doused lamps!
  tryRelightDuskLamps(world) {
    if (!world || !world.relightLampAt) return false;
    if (world.isExteriorLampHours && !world.isExteriorLampHours()) {
      this.clearWorkErrand('dusk_lamps');
      return false;
    }
    if (this.isIntentBlocked(world, 'dusk_lamps') ||
        this.isActionBlocked(world, 'Relighting snuffed streetlamp') ||
        this.isActionBlocked(world, 'Lighting evening streetlamps')) {
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const isRaining = world.weather === 'Rain';

    const canRelightTile = (x, y) => {
      const idx = y * world.w + x;
      const t = world.grid[y][x];
      if (!t || t.onFire) return false;
      if (t.type.isLamp) {
        if (t.lampOutReason !== 'snuffed' && t.lampOutReason !== 'doused') return false;
        if (isRaining && t.type === T.TORCH_POST && t.lampOutReason === 'doused') return false;
        const eid = world.getLampPostEstateId ? world.getLampPostEstateId(x, y, idx) : 0;
        if (eid > 0) {
          return Boolean(world.isEstateLampLitAllowed && world.isEstateLampLitAllowed(eid));
        }
        return world.hasLivingVillageAdult ? world.hasLivingVillageAdult() : true;
      }
      if (world.porchLanternGrid && world.porchLanternGrid[idx] === 2) {
        const eid = world.getPorchLanternEstateId ? world.getPorchLanternEstateId(x, y, idx) : 0;
        return Boolean(eid > 0 && world.isEstateLampLitAllowed && world.isEstateLampLitAllowed(eid));
      }
      return false;
    };

    let target = null;
    if (this._errandDomain === 'dusk_lamps' && world.tickCount < this._errandUntil &&
        world.inBounds(this._errandSpotX, this._errandSpotY)) {
      if (canRelightTile(this._errandSpotX, this._errandSpotY)) {
        target = { x: this._errandSpotX, y: this._errandSpotY };
      }
    }

    if (!target) {
      let bestD = 999;
      const minY = Math.max(1, this.y - 24);
      const maxY = Math.min(world.h - 2, this.y + 24);
      const minX = Math.max(1, this.x - 24);
      const maxX = Math.min(world.w - 2, this.x + 24);

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (this.isTargetBlacklisted(world, x, y)) continue;
          if (!canRelightTile(x, y)) continue;

          const d = Math.abs(x - this.x) + Math.abs(y - this.y);
          if (d < bestD) {
            bestD = d;
            target = { x, y };
          }
        }
      }
    }

    if (!target) {
      this.clearWorkErrand('dusk_lamps');
      return false;
    }

    const d = Math.abs(target.x - this.x) + Math.abs(target.y - this.y);
    if (d <= 1) {
      world.relightLampAt(target.x, target.y);
      this.clearWorkErrand('dusk_lamps');
      this.action = 'Relit snuffed streetlamp!';
      this._didStationaryWork = true;
      if (this.thoughtCooldown <= 0 && Math.random() < 0.35) {
        this.say('Lamps relit for the night watch—shadows stay back.', 'social', false);
      }
      this.moveCooldown = 3;
      return true;
    }

    if (!this.moveAdjacentTo(world, target.x, target.y)) {
      this.blacklistTarget(world, target.x, target.y, 160);
      this.clearWorkErrand('dusk_lamps');
      return false;
    }
    this.commitWorkErrand(world, 'dusk_lamps', 130, 'relight', target.x, target.y);
    this.action = 'Relighting snuffed streetlamp';
    return true;
  },

  // --- v1.5.0: TAVERNKEEP BREWING (SAFE RAW SURPLUS ONLY) & EVENING BAR TENDING ---

  // v3.4.3: Resolve a walkable interior Mead Hall floor tile beside solid fixtures (brewing_vat, hearth)
  findTavernStandTileNear(world, tv, tx, ty, maxDist = 2) {
    if (!world || !tv || !world.inBounds(tx, ty)) return null;
    let bestX = -1, bestY = -1, bestD = 999999;
    const maxR = Math.max(1, maxDist | 0);
    for (let dy = -maxR; dy <= maxR; dy++) {
      const ny = ty + dy;
      if (ny < 0 || ny >= world.h) continue;
      for (let dx = -maxR; dx <= maxR; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = tx + dx;
        if (nx < 0 || nx >= world.w) continue;
        const nt = world.grid[ny][nx];
        if (!nt || !nt.isIndoors || (tv.roomId > 0 && nt.roomId !== tv.roomId)) continue;
        if (Sim.isAnyDoorTile(nt.type)) continue;
        if (!world.isTileWalkable(nt) || !this.isPassableForPath(nt)) continue;
        const d = Math.abs(nx - this.x) + Math.abs(ny - this.y);
        if (d < bestD) { bestD = d; bestX = nx; bestY = ny; }
      }
    }
    return bestX >= 0 ? { x: bestX, y: bestY } : null;
  },

  stepTavernkeepDuty(world, npcs, log) {
    if (this.isOffMapOrOut(world) || !world || !world.tavern || world.tavernEstateId <= 0) return false;
    if (this.isExiled || this.isCondemned || this.isImprisoned || this.getStage() === 'Child') return false;
    const T = Sim.CONFIG.TILES;
    if (!world.tavern || (world.getEstateById && !world.getEstateById(world.tavern.estateId))) {
      if (world.recalculateRooms) world.recalculateRooms();
    }
    const tv = world.tavern;
    if (!tv) return false;
    const tvLive = tv;
    const inEveningBar = world.hour >= 17.5 && world.hour < 23.0;
    const insideTavern = world.isInsideTavern ? world.isInsideTavern(this.x, this.y) : false;

    // 1. Keep Tavern Hearth burning comfortably if fuel is low and Tavernkeep carries wood
    if (tv.hearthX >= 0 && world.inBounds(tv.hearthX, tv.hearthY)) {
      const ht = world.grid[tv.hearthY][tv.hearthX];
      if (ht && ht.type === T.HEARTH && !ht.onFire && ht.fuel < 60 && this.inventory.wood >= 1) {
        const hd = Math.abs(tv.hearthX - this.x) + Math.abs(tv.hearthY - this.y);
        if (hd <= 1) {
          ht.fuel = Math.min(T.HEARTH.fuel || 240, ht.fuel + 110);
          ht.temp = Math.max(ht.temp, 200);
          this.inventory.wood--;
          this.action = 'Stoking Mead Hall hearth';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (this.moveAdjacentTo(world, tv.hearthX, tv.hearthY)) {
          this.action = 'Heading to stoke Mead Hall hearth';
          return true;
        }
      }
    }

    // 2. Evening Bar Shift (17:30-23:00): calm rowdy patrons & serve mugs
    if (inEveningBar) {
      let rowdyA = null;
      let rowdyB = null;
      if (npcs) {
        for (let i = 0; i < npcs.length && !rowdyA; i++) {
          const p = npcs[i];
          if (!p || p === this || p.isOffMapOrOut(world) || p.isImprisoned || !world.isInsideTavern(p.x, p.y)) continue;
          if (p.isTavernBrawl && p.combatTargetId > 0) {
            rowdyA = p;
            rowdyB = npcs[p.combatTargetId - 1] || null;
            break;
          }
          if ((p.intoxication || 0) >= 0.28 && !p.onCd(Sim.CD.TAVERN_BRAWL, world.tickCount)) {
            for (let j = i + 1; j < npcs.length; j++) {
              const q = npcs[j];
              if (!q || q === this || q.isOffMapOrOut(world) || q.isImprisoned || !world.isInsideTavern(q.x, q.y)) continue;
              if ((q.intoxication || 0) >= 0.28 && p.getTrust(q.id) <= -0.20) {
                rowdyA = p;
                rowdyB = q;
                break;
              }
            }
          }
        }
      }

      if (!insideTavern) {
        const destX = tv.vatX >= 0 ? tv.vatX : tv.doorX;
        const destY = tv.vatY >= 0 ? tv.vatY : tv.doorY;
        if (this.moveToward(world, destX, destY)) {
          this.action = 'Heading to tend Mead Hall bar';
          return true;
        }
      }

      if (rowdyA) {
        const rd = Math.abs(rowdyA.x - this.x) + Math.abs(rowdyA.y - this.y);
        if (rd > 2) {
          if (this.moveToward(world, rowdyA.x, rowdyA.y)) {
            this.action = 'Calming rowdy patrons';
            return true;
          }
        }
        const calmChance = Math.min(
          0.90,
          0.48 + (this.hasTrait('peacemaker') ? 0.25 : 0) + (this.hasTrait('silver_tongued') ? 0.15 : 0) + this.dna.sociability * 0.15
        );
        if (Math.random() < calmChance) {
          if (rowdyA.combatTargetId > 0 && rowdyA.isTavernBrawl) {
            rowdyA.combatTargetId = 0;
            rowdyA.combatTimer = 0;
            rowdyA.isNonLethalBrawl = false;
            rowdyA.isTavernBrawl = false;
          }
          if (rowdyB && rowdyB.combatTargetId > 0 && rowdyB.isTavernBrawl) {
            rowdyB.combatTargetId = 0;
            rowdyB.combatTimer = 0;
            rowdyB.isNonLethalBrawl = false;
            rowdyB.isTavernBrawl = false;
          }
          rowdyA.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 200);
          if (rowdyB) {
            rowdyB.setCd(Sim.CD.TAVERN_BRAWL, world.tickCount + 200);
            rowdyA.adjustTrust(rowdyB.id, 0.06);
            rowdyB.adjustTrust(rowdyA.id, 0.06);
          }
          this.action = 'Calming rowdy patrons';
          this.say(`Easy there, ${rowdyA.name}! Drink slow or take it outside!`, 'social', false);
          this._didStationaryWork = true;
          this.moveCooldown = 6;
          return true;
        }
      }

      if (tv.vatX >= 0 && (Math.abs(this.x - tv.vatX) + Math.abs(this.y - tv.vatY) > 2)) {
        const vStand = this.findTavernStandTileNear(world, tv, tv.vatX, tv.vatY, 2);
        if (vStand && this.moveToward(world, vStand.x, vStand.y)) {
          this.action = 'Serving mugs at the Tavern';
          return true;
        }
      }

      if (npcs && world.tickCount % 18 === 0) {
        for (let pi = 0; pi < npcs.length; pi++) {
          const p = npcs[pi];
          if (!p || p === this || p.isOffMapOrOut(world) || !world.isInsideTavern(p.x, p.y)) continue;
          if (p.adjustPsyche) p.adjustPsyche(1.5, 'social');
        }
      }
      this.action = 'Serving mugs at the Tavern';
      this._didStationaryWork = true;
      this.moveCooldown = 6;
      return true;
    }

    // 3. Daytime Safe-Surplus Brewing (06:00-17:30, plus early-evening top-up up to 20:30 when cask <= 6)
    const aleCap = world.tavernAleCap || 60;
    const inBrewWindow = world.hour >= 6.0 && (world.hour < 17.5 || (world.hour < 20.5 && (world.tavernAle || 0) <= 6));
    if ((world.tavernAle || 0) < aleCap && inBrewWindow && world.tickCount >= (this._brewCooldownUntil || 0)) {
      let livingPop = 0;
      let adultCount = 0;
      if (npcs) {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || !o.alive || o.isOffMap) continue;
          livingPop++;
          if (!o.isExiled && !o.isCondemned && (!o.getStage || o.getStage() !== 'Child')) adultCount++;
        }
      }
      const isWinter = world.season === 'Winter';
      const safetyFloor = isWinter
        ? Math.max(36, Math.ceil(livingPop * 1.8))
        : Math.max(24, Math.ceil(adultCount * 1.4));
      const foodInfo = world.getTotalVillageEdibleFood ? world.getTotalVillageEdibleFood() : { total: 0, rawBerries: 0, grain: 0 };
      const canBrewGrain = (foodInfo.grain >= 2 && (foodInfo.total >= safetyFloor + 2 || (foodInfo.grain >= 6 && foodInfo.total >= 20)));
      const canBrewBerryMead = (!canBrewGrain && foodInfo.rawBerries >= 6 && foodInfo.total >= Math.max(18, Math.ceil(livingPop * 1.0)));
      const canBrewAny = (foodInfo.total >= safetyFloor + 2 && (foodInfo.rawBerries + foodInfo.grain) >= 2);
      if ((canBrewGrain || canBrewBerryMead || canBrewAny) && tvLive.vatX >= 0) {
        const vd = Math.max(Math.abs(this.x - tvLive.vatX), Math.abs(this.y - tvLive.vatY));
        if (vd <= 1) {
          if (tvLive.hasBrewingVat === false && world.inBounds(tvLive.vatX, tvLive.vatY) && (this.inventory.wood || 0) >= 1) {
            world.setTile(tvLive.vatX, tvLive.vatY, T.BREWING_VAT, null, this);
            this.inventory.wood--;
            if (world.recalculateRooms) world.recalculateRooms();
          }
          const isBerryFallback = !canBrewGrain && canBrewBerryMead;
          const used = world.consumeSurplusRawForBrewing(2, tvLive.vatX, tvLive.vatY, isBerryFallback ? Math.min(safetyFloor, 16) : safetyFloor);
          if (used >= 2) {
            const aleGain = isBerryFallback ? 4 : 6;
            world.tavernAle = Math.min(aleCap, (world.tavernAle || 0) + aleGain);
            if (world.stats) world.stats.tavernAle = world.tavernAle;
            this._brewCooldownUntil = world.tickCount + (isBerryFallback ? 36 : 28);
            this.action = isBerryFallback ? 'Brewing berry mead at the Tavern' : 'Brewing mead at the Tavern';
            this._didStationaryWork = true;
            if (this.thoughtCooldown <= 0 && Math.random() < 0.25) {
              this.say(isBerryFallback ? `Fresh cask of berry mead! (${world.tavernAle}/${aleCap})` : `Fresh cask of honeyed mead! (${world.tavernAle}/${aleCap})`, 'social', false);
            }
            this.moveCooldown = 8;
            return true;
          }
          this._brewCooldownUntil = world.tickCount + 120;
        } else {
          const bStand = this.findTavernStandTileNear(world, tv, tvLive.vatX, tvLive.vatY, 1);
          if (bStand && this.moveToward(world, bStand.x, bStand.y)) {
            this.action = canBrewGrain ? 'Heading to brew mead at the Tavern' : 'Heading to brew berry mead at the Tavern';
            return true;
          }
        }
      }
    }

    // 4. Daytime Off-Brew Mead Hall Upkeep (06:00-17:30): repair hall, haul firewood, tend nearby drying racks, clean/tend inside
    if (world.hour >= 6.0 && world.hour < 17.5) {
      const shelteredWeather = Boolean(this.shouldStaySheltered && this.shouldStaySheltered(world));

      // 4a. Repair worn Mead Hall walls, door, tables, bar counters, brewing vat, or hearth
      let repairTile = null;
      let repairRatio = 0.85;
      const rMinY = Math.max(1, tv.y0 - 1);
      const rMaxY = Math.min(world.h - 2, tv.y0 + tv.h);
      const rMinX = Math.max(1, tv.x0 - 1);
      const rMaxX = Math.min(world.w - 2, tv.x0 + tv.w);
      for (let y = rMinY; y <= rMaxY; y++) {
        for (let x = rMinX; x <= rMaxX; x++) {
          const t = world.grid[y][x];
          if (!t || t.onFire || !t.type || !t.type.maxIntegrity || !isFinite(t.type.maxIntegrity)) continue;
          if (world.isTileInActiveConstructionSite && world.isTileInActiveConstructionSite(x, y, 0)) continue;
          const belongs = (t.roomId === tv.roomId) ||
            (world.structureEstateGrid && world.structureEstateGrid[y * world.w + x] === tv.estateId) ||
            (x === tv.doorX && y === tv.doorY);
          if (!belongs) continue;
          const ratio = (t.integrity || 0) / t.type.maxIntegrity;
          if (ratio < repairRatio) {
            repairRatio = ratio;
            repairTile = { x, y, mat: (t.type === T.STONE_WALL || t.type === T.ASHLAR_WALL) ? 'stone' : 'wood' };
          }
        }
      }
      if (repairTile) {
        if (this.inventory[repairTile.mat] >= 1) {
          const rd = Math.abs(repairTile.x - this.x) + Math.abs(repairTile.y - this.y);
          if (rd <= 1) {
            const rt = world.grid[repairTile.y][repairTile.x];
            rt.integrity = rt.type.maxIntegrity;
            this.inventory[repairTile.mat]--;
            this.action = 'Repairing Mead Hall';
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            return true;
          }
          if (this.moveAdjacentTo(world, repairTile.x, repairTile.y)) {
            this.action = 'Heading to repair Mead Hall';
            return true;
          }
        } else if (!shelteredWeather && this.freeCarrySpace() >= 1) {
          if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, repairTile.mat, 1, 22)) {
            return true;
          }
          const nodeT = repairTile.mat === 'stone' ? T.STONE_NODE : T.TREE;
          if (this.seekAndHarvest(world, nodeT, 'Gathering materials for Mead Hall upkeep', log, false)) {
            return true;
          }
        }
      }

      // 4b. Haul firewood for the Mead Hall Hearth
      if (tv.hearthX >= 0 && world.inBounds(tv.hearthX, tv.hearthY)) {
        const ht = world.grid[tv.hearthY][tv.hearthX];
        if (ht && ht.type === T.HEARTH && !ht.onFire) {
          if (this.inventory.wood >= 1 && ht.fuel < 150) {
            const hd = Math.abs(tv.hearthX - this.x) + Math.abs(tv.hearthY - this.y);
            if (hd <= 1) {
              ht.fuel = Math.min(T.HEARTH.fuel || 240, ht.fuel + 110);
              ht.temp = Math.max(ht.temp, 200);
              this.inventory.wood--;
              this.action = 'Stoking Mead Hall hearth';
              this._didStationaryWork = true;
              this.moveCooldown = 3;
              return true;
            }
            const hStand = this.findTavernStandTileNear(world, tv, tv.hearthX, tv.hearthY, 1);
            if (hStand && this.moveToward(world, hStand.x, hStand.y)) {
              this.action = 'Heading to stoke Mead Hall hearth';
              return true;
            }
          } else if (!shelteredWeather && this.inventory.wood < 2 && this.freeCarrySpace() >= 1 &&
                     (ht.fuel < 140 || world.season === 'Autumn' || world.season === 'Winter')) {
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 2 - this.inventory.wood, 22)) {
              return true;
            }
            if (this.seekAndHarvest(world, T.TREE, 'Chopping firewood for Mead Hall hearth', log, false)) {
              return true;
            }
          }
        }
      }

      // 4c. Tend Drying Racks right outside the Mead Hall (within 6 tiles)
      if (!shelteredWeather) {
        const kMinY = Math.max(1, tv.y0 - 6);
        const kMaxY = Math.min(world.h - 2, tv.y0 + tv.h + 5);
        const kMinX = Math.max(1, tv.x0 - 6);
        const kMaxX = Math.min(world.w - 2, tv.x0 + tv.w + 5);
        let fireRackSpot = null;
        let collectRack = null;
        let hangRack = null;
        for (let y = kMinY; y <= kMaxY; y++) {
          for (let x = kMinX; x <= kMaxX; x++) {
            const t = world.grid[y][x];
            if (!t || t.type !== T.DRYING_RACK || t.onFire || !t.storage || !this.isFriendlyStorage(world, t, x, y)) continue;
            if (!fireRackSpot && t.storage.berries > 0 && this.inventory.wood >= 1 && world.tickCount >= (this._tendCuringCooldownUntil || 0)) {
              for (let dy = -2; dy <= 2 && !fireRackSpot; dy++) {
                for (let dx = -2; dx <= 2 && !fireRackSpot; dx++) {
                  const fx = x + dx, fy = y + dy;
                  if (!world.inBounds(fx, fy)) continue;
                  const ft = world.grid[fy][fx];
                  if (ft && (ft.type === T.CAMPFIRE || ft.type === T.HEARTH)) {
                    const maxF = ft.type.fuel || (ft.type === T.HEARTH ? 240 : 170);
                    if (ft.fuel < maxF * 0.40) fireRackSpot = { x: fx, y: fy };
                  }
                }
              }
            }
            if (!collectRack && t.storage.rations >= 3 && this.freeCarrySpace() >= 2 &&
                world.tickCount >= (this._rackCooldownUntil || 0) &&
                (world.tickCount - (t.storage.lastCheckedTick || -999)) >= 150) {
              collectRack = { x, y };
            }
            if (!hangRack && this.inventory.berries > 2 && (t.storage.berries + t.storage.rations) < T.DRYING_RACK.cap &&
                world.tickCount >= (this._rackCooldownUntil || 0)) {
              hangRack = { x, y };
            }
          }
        }
        if (fireRackSpot) {
          const fd = Math.abs(fireRackSpot.x - this.x) + Math.abs(fireRackSpot.y - this.y);
          if (fd <= 1) {
            const ft = world.grid[fireRackSpot.y][fireRackSpot.x];
            const maxF = ft.type.fuel || (ft.type === T.HEARTH ? 240 : 170);
            ft.fuel = maxF;
            if (ft.type === T.HEARTH) ft.temp = 240;
            this.inventory.wood--;
            this._tendCuringCooldownUntil = world.tickCount + 180;
            this.action = 'Tending Mead Hall drying fire';
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          }
          if (this.moveAdjacentTo(world, fireRackSpot.x, fireRackSpot.y)) {
            this.action = 'Tending Mead Hall drying fire';
            return true;
          }
        }
        if (collectRack) {
          const cd = Math.abs(collectRack.x - this.x) + Math.abs(collectRack.y - this.y);
          if (cd <= 1) {
            const rSt = world.grid[collectRack.y][collectRack.x].storage;
            const take = Math.min(this.freeCarrySpace(), rSt.rations);
            rSt.rations -= take;
            rSt.lastCheckedTick = world.tickCount;
            this._rackCooldownUntil = world.tickCount + 150;
            this.inventory.rations += take;
            this.action = 'Tending Mead Hall drying racks';
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          }
          if (this.moveAdjacentTo(world, collectRack.x, collectRack.y)) {
            this.action = 'Tending Mead Hall drying racks';
            return true;
          }
        }
        if (hangRack) {
          const hd = Math.abs(hangRack.x - this.x) + Math.abs(hangRack.y - this.y);
          if (hd <= 1) {
            const rSt = world.grid[hangRack.y][hangRack.x].storage;
            if (!rSt.ownerId) rSt.ownerId = this.id;
            const space = T.DRYING_RACK.cap - (rSt.berries + rSt.rations);
            const give = Math.min(space, this.inventory.berries - 1);
            if (give > 0) {
              this.inventory.berries = Math.max(0, (this.inventory.berries || 0) - give);
              rSt.berries += give;
              rSt.lastCheckedTick = world.tickCount;
              this._rackCooldownUntil = world.tickCount + 150;
              this.action = 'Hanging berries by Mead Hall';
              this._didStationaryWork = true;
              this.moveCooldown = 3;
              return true;
            }
          } else if (this.moveAdjacentTo(world, hangRack.x, hangRack.y)) {
            this.action = 'Hanging berries by Mead Hall';
            return true;
          }
        }
      }

      // 4d. Indoor Mead Hall Tending & Cleaning fallback so off-brew Tavernkeeps stay on duty instead of spamming masonry
      const stations = [];
      if (tv.vatX >= 0 && world.inBounds(tv.vatX, tv.vatY)) stations.push({ x: tv.vatX, y: tv.vatY, adj: true });
      if (tv.bars && tv.bars.length > 0 && world.inBounds(tv.bars[0][0], tv.bars[0][1])) stations.push({ x: tv.bars[0][0], y: tv.bars[0][1], adj: true });
      if (tv.tables && tv.tables.length > 0 && world.inBounds(tv.tables[0][0], tv.tables[0][1])) stations.push({ x: tv.tables[0][0], y: tv.tables[0][1], adj: false });
      if (tv.hearthX >= 0 && world.inBounds(tv.hearthX, tv.hearthY)) stations.push({ x: tv.hearthX, y: tv.hearthY, adj: true });
      if (stations.length > 0) {
        const pick = stations[Math.floor((world.tickCount + this.id * 17) / 70) % stations.length];
        const sd = Math.abs(pick.x - this.x) + Math.abs(pick.y - this.y);
        if (sd > 1 && !this.onCd(Sim.CD.TAVERN_CHORE_MOVE, world.tickCount)) {
          const moved = pick.adj ? this.moveAdjacentTo(world, pick.x, pick.y) : this.moveToward(world, pick.x, pick.y);
          if (moved) {
            this.action = 'Tending the Mead Hall';
            return true;
          }
        }
        if (sd <= 1 || insideTavern) {
          this.setCd(Sim.CD.TAVERN_CHORE_MOVE, world.tickCount + 25);
          this.action = world.season === 'Winter' ? 'Tending Mead Hall hearth & casks' : 'Cleaning Mead Hall tables & casks';
          this._didStationaryWork = true;
          this.moveCooldown = 8;
          return true;
        }
      }
    }

    return false;
  },

  // --- v1.9.0b: COMMITTED FIREWOOD ERRAND, WILD GAME PROCESSING & HUNTING / [POACHER] LOOP ---

  stepCommittedFirewoodErrand(world, log) {
    if (!world || this.isOffMapOrOut(world)) return false;
    const T = Sim.CONFIG.TILES;
    const label = this._actLockTag || 'Gathering wood for curing fire';
    const isCuringFire = label.indexOf('curing fire') >= 0;

    if (isCuringFire && (this.inventory.wood || 0) >= 2) {
      this.clearActivityLock('curing_wood');
      if (this.handleStorageAndPreservation && this.handleStorageAndPreservation(world, log, false)) {
        return true;
      }
      return false;
    }
    if (!isCuringFire && ((this.inventory.wood || 0) >= 3 || this.freeCarrySpace() <= 0)) {
      this.clearActivityLock('curing_wood');
      return false;
    }
    if (this.freeCarrySpace() <= 0) {
      this.clearActivityLock('curing_wood');
      return false;
    }
    if (this.seekAndHarvest(world, T.TREE, label.indexOf('Heading to build') === 0 ? 'Gathering wood for curing fire' : label, log, false, 28)) {
      return true;
    }
    this.clearActivityLock('curing_wood');
    return false;
  },

  tryProcessRawGame(world, log = null) {
    if (!world || this.isOffMapOrOut(world)) return false;
    const T = Sim.CONFIG.TILES;
    const hasRawMeat = (this.inventory.rawMeat || 0) > 0;
    const hasRawHide = (this.inventory.rawHide || 0) > 0;
    const hasRawFish = (this.inventory.rawFish || 0) > 0;
    if (!hasRawMeat && !hasRawHide && !hasRawFish) return false;

    // 1. Prefer loading rawMeat / rawHide / rawFish onto an outdoor Drying Rack with open capacity!
    const rack = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
      if (tile.type !== T.DRYING_RACK || tile.isIndoors || !tile.storage) return false;
      if (!this.isFriendlyStorage(world, tile, sx, sy)) return false;
      return world.getStorageUsed(tile.storage) < (tile.type.cap || 16);
    }, 48);

    if (rack) {
      const d = Math.abs(rack.x - this.x) + Math.abs(rack.y - this.y);
      if (d <= 1) {
        const st = world.grid[rack.y][rack.x].storage;
        if (!st.ownerId) st.ownerId = this.id;
        let space = Math.max(0, (T.DRYING_RACK.cap || 16) - world.getStorageUsed(st));
        let hungMeat = 0;
        let hungHide = 0;
        let hungFish = 0;
        if (hasRawMeat && space > 0) {
          hungMeat = Math.min(space, this.inventory.rawMeat);
          this.inventory.rawMeat -= hungMeat;
          st.rawMeat = (st.rawMeat || 0) + hungMeat;
          space -= hungMeat;
        }
        if (hasRawFish && space > 0) {
          hungFish = Math.min(space, this.inventory.rawFish);
          this.inventory.rawFish -= hungFish;
          st.rawFish = (st.rawFish || 0) + hungFish;
          space -= hungFish;
        }
        if ((this.inventory.rawHide || 0) > 0 && space > 0) {
          hungHide = Math.min(space, this.inventory.rawHide);
          this.inventory.rawHide -= hungHide;
          st.rawHide = (st.rawHide || 0) + hungHide;
          space -= hungHide;
        }
        if (hungMeat > 0 || hungHide > 0 || hungFish > 0) {
          st.lastCheckedTick = world.tickCount;
          if (this.hasTrait('smokemaster') || this.calling === 'Provisioner' || this.calling === 'Hunter') {
            st.smokemasterUntil = world.tickCount + 320;
          }
          if (this.clearTaskCommit) this.clearTaskCommit('haul_raw_fish');
          this.action = hungFish > 0 ? 'Hanging raw fish to smoke' : (hungMeat > 0 ? 'Hanging wild game to smoke' : 'Stretching raw hide on drying rack');
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
      } else if (this.moveAdjacentTo(world, rack.x, rack.y)) {
        if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'haul_raw_fish', 38);
        this._activeIntentTag = 'hang_rack';
        this.action = hasRawFish ? 'Taking raw fish to drying rack' : (hasRawMeat ? 'Taking raw game to drying rack' : 'Taking raw hide to drying rack');
        return true;
      }
    }

    // 2. Direct Smokehouse / Curing-Fire Smoking & Workyard Hide-Tanning fallback when racks are full or not built yet!
    if (hasRawMeat || hasRawFish) {
      const fire = this.findNearestReachableTile(world, T.CAMPFIRE, 24, (t) => !t.onFire && t.fuel > 0) ||
                   this.findNearestReachableTile(world, T.HEARTH, 24, (t) => !t.onFire && t.fuel > 0 &&
                     (this.isCommonfolk || !(t.isIndoors && t.roomId > 0 && world.rooms && world.rooms[t.roomId - 1] && world.rooms[t.roomId - 1].isBoardingHallRoom)));
      if (fire) {
        const fd = Math.abs(fire.x - this.x) + Math.abs(fire.y - this.y);
        if (fd <= 1) {
          const stepGain = (this.hasTrait('smokemaster') || this.calling === 'Provisioner' || this.calling === 'Hunter') ? 40 : 28;
          if (hasRawFish) {
            this._smokeFishProg = (this._smokeFishProg || 0) + stepGain;
            if (this._smokeFishProg >= 100) {
              this._smokeFishProg = 0;
              this.inventory.rawFish--;
              this.inventory.smokedFish = (this.inventory.smokedFish || 0) + 1;
              if (world.stats) world.stats.lifetimeCured = (world.stats.lifetimeCured || 0) + 1;
              this.action = 'Smoked fish over curing fire';
            } else {
              this.action = 'Smoking fish over curing fire';
            }
          } else {
            this._smokeGameProg = (this._smokeGameProg || 0) + stepGain;
            if (this._smokeGameProg >= 100) {
              this._smokeGameProg = 0;
              this.inventory.rawMeat--;
              this.inventory.smokedMeat = (this.inventory.smokedMeat || 0) + 1;
              if (world.stats) world.stats.lifetimeCured = (world.stats.lifetimeCured || 0) + 1;
              this.action = 'Smoked wild game over fire';
            } else {
              this.action = 'Smoking wild game over curing fire';
            }
          }
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        if (!(this.onCd(Sim.CD.TASK_HYST, world.tickCount) && this._taskHystTag === 'bedchamber') &&
            this.moveAdjacentTo(world, fire.x, fire.y)) {
          this.setCd(Sim.CD.TASK_HYST, world.tickCount + 55);
          this._taskHystTag = 'cure_fish';
          this.action = hasRawFish ? 'Taking raw fish to curing fire' : 'Taking raw meat to curing fire';
          return true;
        }
      }
    }

    if (hasRawHide) {
      const yard = this.findHomeAnchoredStorage(world, (tile, sx, sy) => {
        if (!tile.storage || tile.onFire) return false;
        if (!this.isCommonfolk && tile.isIndoors && tile.roomId > 0 && world.rooms &&
            world.rooms[tile.roomId - 1] && world.rooms[tile.roomId - 1].isBoardingHallRoom) return false;
        return this.isFriendlyStorage(world, tile, sx, sy);
      }, 48);
      const nearWorkyard = !yard || (Math.abs(yard.x - this.x) + Math.abs(yard.y - this.y)) <= 2;
      if (nearWorkyard) {
        const stepGain = (this.hasTrait('smokemaster') || this.calling === 'Provisioner') ? 40 : 28;
        this._tanHideProg = (this._tanHideProg || 0) + stepGain;
        if (this._tanHideProg >= 100) {
          this._tanHideProg = 0;
          this.inventory.rawHide--;
          this.inventory.curedLeather = (this.inventory.curedLeather || 0) + 1;
          this.action = 'Cured raw hide into leather';
        } else {
          this.action = 'Tanning raw hide into leather';
        }
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      if (yard && this.moveAdjacentTo(world, yard.x, yard.y)) {
        this.action = 'Taking raw hide to workyard';
        return true;
      }
    }

    return false;
  },

  isPrivatePoachingTurf(world, x, y, npcs = null) {
    if (!world || !world.inBounds(x, y)) return 0;
    const idx = y * world.w + x;
    const eid = (world.structureEstateGrid && world.structureEstateGrid[idx] > 0)
      ? world.structureEstateGrid[idx]
      : ((world.lotEstateGrid && world.lotEstateGrid[idx] > 0) ? world.lotEstateGrid[idx] : 0);
    if (eid <= 0) return 0;
    const est = world._estateById ? world._estateById[eid] : (world.getEstateById ? world.getEstateById(eid) : null);
    if (est && (est.isGaol || est.isTavern || est.isBoardingHall)) return 0;
    const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    if (myEstId > 0 && myEstId === eid) return 0;
    const roster = npcs || this._npcs || world._npcsRef || null;
    const res = world.getEstateResidentsInfo
      ? world.getEstateResidentsInfo(eid, roster)
      : (world._estateResCache ? world._estateResCache[eid] : null);
    if (!res || res.isAbandoned) return 0;
    return eid;
  },

  tryForageAndDeliverHerbsForApothecary(world, npcs, log = null, maxRad = 22) {
    if (!world || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.geniusRole === 'Alchemist') return false;
    if (!world.getRegistryForTile) return false;
    const T = Sim.CONFIG.TILES;
    const shelfReg = world.getRegistryForTile(T.APOTHECARY_SHELF);
    const alembicReg = world.getRegistryForTile(T.ALEMBIC);
    if ((!shelfReg || shelfReg.length === 0) && (!alembicReg || alembicReg.length === 0)) return false;
    const storedHerbs = (world.stats && world.stats.storedHerbs) || 0;
    const invHerbs = this.inventory.herbs || 0;
    const hasHerbLock = this._actLockDomain === 'herb_delivery' && world.tickCount < (this._actLockUntil || 0);
    if (invHerbs <= 0 && hasHerbLock && this.clearActivityLock) {
      this.clearActivityLock('herb_delivery');
    }

    if (invHerbs > 0 && shelfReg && shelfReg.length > 0 && (hasHerbLock || (storedHerbs < 10 && !this.onCd(Sim.CD.HERB_DELIVER, world.tickCount)))) {
      const myEstId = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
      let best = null;
      let bestD = 999;
      for (let i = 0; i < shelfReg.length; i++) {
        const ref = shelfReg[i];
        if (!world.inBounds(ref.x, ref.y)) continue;
        if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, ref.x, ref.y)) continue;
        const t = world.grid[ref.y][ref.x];
        if (!t || t.type !== T.APOTHECARY_SHELF || t.onFire || !t.apothecary) continue;
        if (!t.isIndoors || t.roomId <= 0) continue;
        if (this.isRoomBloodiedForMe && this.isRoomBloodiedForMe(world, t.roomId)) continue;
        const shelfEstId = (t.apothecary.estateId > 0)
          ? t.apothecary.estateId
          : (world.getEstateIdForRoom ? world.getEstateIdForRoom(t.roomId) : 0);
        if (myEstId > 0 && shelfEstId > 0 && myEstId !== shelfEstId &&
            world.areEstatesFeuding && world.areEstatesFeuding(myEstId, shelfEstId)) {
          continue;
        }
        const ap = t.apothecary;
        const used = (ap.herbs || 0) + (ap.poultice || 0) + (ap.frostTonic || 0) + (ap.calmingDraught || 0) + (ap.nightshade || 0) + (ap.poisonVial || 0);
        if (used >= (T.APOTHECARY_SHELF.cap || 24)) continue;
        const d = Math.abs(ref.x - this.x) + Math.abs(ref.y - this.y);
        if (d < bestD && d <= 48) {
          // Verify reachability to shelf or an adjacent passable interior tile (temporarily exempting Commonfolk private-yard penalty)
          let reachable = d <= 1;
          if (!reachable && this.canReachTileBFS) {
            const prevLockDom = this._actLockDomain;
            const prevLockUntil = this._actLockUntil;
            this._actLockDomain = 'herb_delivery';
            this._actLockUntil = world.tickCount + 2;
            if (this.isPassableForPath(t)) {
              reachable = this.canReachTileBFS(world, ref.x, ref.y, 48);
            } else {
              for (let dk = 0; dk < 4 && !reachable; dk++) {
                const ax = ref.x + DIRS_4[dk][0];
                const ay = ref.y + DIRS_4[dk][1];
                if (world.inBounds(ax, ay) && this.isPassableForPath(world.grid[ay][ax]) &&
                    this.canReachTileBFS(world, ax, ay, 48)) {
                  reachable = true;
                }
              }
            }
            this._actLockDomain = prevLockDom;
            this._actLockUntil = prevLockUntil;
          } else {
            reachable = true;
          }
          if (!reachable) continue;
          bestD = d;
          best = { x: ref.x, y: ref.y, tile: t };
        }
      }
      if (best) {
        const curT = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
        const chebD = Math.max(Math.abs(best.x - this.x), Math.abs(best.y - this.y));
        const sameRm = Boolean(curT && curT.isIndoors && best.tile.isIndoors && curT.roomId > 0 && curT.roomId === best.tile.roomId);
        if (chebD <= 1 || (sameRm && chebD <= 2)) {
          const ap = best.tile.apothecary;
          const used = (ap.herbs || 0) + (ap.poultice || 0) + (ap.frostTonic || 0) + (ap.calmingDraught || 0) + (ap.nightshade || 0) + (ap.poisonVial || 0);
          const mv = Math.min(invHerbs, Math.max(0, (T.APOTHECARY_SHELF.cap || 24) - used));
          if (mv > 0) {
            this.inventory.herbs -= mv;
            ap.herbs = (ap.herbs || 0) + mv;
            if (this.clearActivityLock) this.clearActivityLock('herb_delivery');
            this.setCd(Sim.CD.HERB_DELIVER, 0);
            this.action = 'Delivering herbs to Apothecary';
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          }
        } else {
          if (this.setActivityLock) {
            this.setActivityLock('herb_delivery', world.tickCount + 90, best.x, best.y, 'Delivering herbs to Apothecary');
          }
          if (this.moveAdjacentTo(world, best.x, best.y) || this.moveToward(world, best.x, best.y)) {
            this.action = 'Delivering herbs to Apothecary';
            return true;
          }
          if (this.clearActivityLock) this.clearActivityLock('herb_delivery');
          if (this.blacklistTarget) this.blacklistTarget(world, best.x, best.y, 240);
          this.setCd(Sim.CD.HERB_DELIVER, world.tickCount + 240);
          return false;
        }
      } else if (hasHerbLock && this.clearActivityLock) {
        this.clearActivityLock('herb_delivery');
        this.setCd(Sim.CD.HERB_DELIVER, world.tickCount + 240);
      }
    }

    if (world.season !== 'Winter' && storedHerbs < 6 && invHerbs < 2 && this.freeCarrySpace() >= 1 &&
        (!this.canStartOutdoorResourceTrek || this.canStartOutdoorResourceTrek(world))) {
      if (this.seekAndHarvest(world, T.HERB_PATCH, 'Foraging herbs for Apothecary', log, false, maxRad)) {
        return true;
      }
    }
    return false;
  },

  tryHuntWildGame(world, npcs, log = null) {
    if (!world || !world.wildlife || this.isOffMapOrOut(world) || this.isImprisoned) return false;
    if (this.getStage() === 'Child' || this.hasTrait('pacifist') || this.geniusRole) return false;
    const isPrimaryHunter = this.calling === 'Hunter' ||
      this.specialGuestId === 'gerald_rivera' ||
      this.specialGuestId === 'clay_tonne' ||
      this.specialGuestId === 'elver_spud';
    const minHuntSpace = isPrimaryHunter ? 1 : 2;
    if (this.freeCarrySpace() < minHuntSpace) {
      this._huntTargetId = 0;
      return false;
    }
    const isPoacher = this.hasTrait('poacher');
    const isIllegalPoacher = !isPrimaryHunter && isPoacher;
    if (!isPrimaryHunter && !isIllegalPoacher) return false;
    const isDesignatedHunter = true;

    const continuingHunt = this._actLockDomain === 'wild_hunt' && world.tickCount < (this._actLockUntil || 0);
    if (!continuingHunt && this.onCd(Sim.CD.HUNT, world.tickCount)) return false;

    const hasBridge = world.hasAnyRiverBridge ? world.hasAnyRiverBridge() : true;
    const maxHuntDist = isPrimaryHunter
      ? 56
      : ((isPoacher || this.hasTrait('pathfinder')) ? 34 : (this.calling === 'Provisioner' ? 30 : 12));

    let target = this._huntTargetId > 0 && world.getWildlifeById ? world.getWildlifeById(this._huntTargetId) : null;
    if (target) {
      const privEid = this.isPrivatePoachingTurf(world, target.x, target.y, npcs);
      const isBounty = isPrimaryHunter && (target.id === this._priorityHuntAnimalId || (target.bountyUntil || 0) > world.tickCount);
      const targetLocked = !world.inBounds(target.x, target.y) ||
        Boolean(world.grid[target.y][target.x] && world.grid[target.y][target.x].frontierLocked) ||
        Boolean(world.isTileUnlocked && !world.isTileUnlocked(target.x, target.y));
      if (targetLocked ||
          (privEid > 0 && !isPoacher && !isBounty) ||
          (!hasBridge && world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, target.x, target.y)) ||
          (Math.abs(target.x - this.x) + Math.abs(target.y - this.y)) > maxHuntDist + 10) {
        if (target.targetedById === this.id) target.targetedById = 0;
        target = null;
        this._huntTargetId = 0;
      }
    }

    if (!target) {
      let bestScore = 999999;
      for (let i = 0; i < world.wildlife.length; i++) {
        const an = world.wildlife[i];
        if (!an || !an.active || !world.inBounds(an.x, an.y)) continue;
        if ((world.grid[an.y][an.x] && world.grid[an.y][an.x].frontierLocked) ||
            (world.isTileUnlocked && !world.isTileUnlocked(an.x, an.y))) continue;
        if (an.targetedById > 0 && an.targetedById !== this.id) continue;
        if (!hasBridge && world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, an.x, an.y)) continue;
        const d = Math.abs(an.x - this.x) + Math.abs(an.y - this.y);
        if (d > maxHuntDist) continue;
        const privEid = this.isPrivatePoachingTurf(world, an.x, an.y, npcs);
        const isBounty = isPrimaryHunter && (an.id === this._priorityHuntAnimalId || (an.bountyUntil || 0) > world.tickCount);
        if (privEid > 0 && !isPoacher && !isBounty) continue;
        // [poacher] actively favors fat manor/estate-yard game when unwitnessed or bold; Hunters prioritize crop-raid bounties!
        const poachBonus = (isPoacher && privEid > 0) ? -6 : 0;
        const bountyBonus = isBounty ? -50 : 0;
        const sc = d + poachBonus + bountyBonus;
        if (sc < bestScore) {
          bestScore = sc;
          target = an;
        }
      }
    }

    if (!target) {
      this._huntTargetId = 0;
      this.clearActivityLock('wild_hunt');
      this.setCd(Sim.CD.HUNT, world.tickCount + 45);
      return false;
    }

    // v3.2.0: Witness-aware deferral for illegal Poachers before initiating a stalk
    if (isIllegalPoacher && !continuingHunt && this.checkPoacherWitnessRisk) {
      const pRisk = this.checkPoacherWitnessRisk(world, npcs || this._npcs || world._npcsRef, target.x, target.y);
      if (pRisk && pRisk.blocked) {
        this._crimeDeferUntil = world.tickCount + 90 + ((this.id * 17) % 60);
        if (target.targetedById === this.id) target.targetedById = 0;
        this._huntTargetId = 0;
        return false;
      }
    }

    this._huntTargetId = target.id;
    target.targetedById = this.id;
    const chebD = Math.max(Math.abs(target.x - this.x), Math.abs(target.y - this.y));
    const toolDef = (Sim.CONFIG.TOOLS && Sim.CONFIG.TOOLS[this.tool]) || { rank: 0, dmg: 6 };
    const reachDist = (toolDef.rank || 0) >= 1 ? 2 : 1;

    if (chebD <= reachDist) {
      if (this.specialGuestId === 'elver_spud' && Math.random() < 0.22) {
        target.fleeTicks = 40;
        this.hp = Math.max(15, this.hp - 3);
        if (this.say) this.say('Be vewy quiet—BLAM! Blast it!', 'warn', true);
        this.action = 'Comical hunting misfire!';
        this.moveCooldown = 4;
        return true;
      }
      let strikeDmg = 12 + (toolDef.dmg || 6) + (isPrimaryHunter ? 8 : 0) + (this.hasTrait('pathfinder') ? 6 : 0);
      if (this.specialGuestId === 'gerald_rivera' || this.specialGuestId === 'clay_tonne') strikeDmg *= 2;
      target.hp -= strikeDmg;
      if (target.kind === 'boar' && target.hp > 0 && (toolDef.rank || 0) === 0 && this.hp > 25) {
        this.hp = Math.max(15, this.hp - 3); // Tusk graze when hunting boar bare-handed
      }
      if (target.hp > 0) {
        target.fleeTicks = 8;
        this.setActivityLock('wild_hunt', world.tickCount + 45, target.x, target.y, 'wild_hunt');
        this.action = `Hunting wild ${target.kind}`;
        this._didStationaryWork = true;
        this.moveCooldown = 2;
        return true;
      }

      // Clean harvest!
      const killX = target.x;
      const killY = target.y;
      const killedKind = target.kind;
      const killedId = target.id;
      const poachedEstateId = this.isPrivatePoachingTurf(world, killX, killY, npcs);
      target.active = false;
      target.id = 0;
      target.targetedById = 0;
      target.bountyUntil = 0;
      target.bountyById = 0;
      this._huntTargetId = 0;
      this.clearActivityLock('wild_hunt');
      this.setCd(Sim.CD.HUNT, world.tickCount + (this.specialGuestId === 'clay_tonne' ? 25 : (this.specialGuestId === 'elver_spud' ? 30 : (isPrimaryHunter ? 65 : (this.calling === 'Provisioner' ? 110 : 170)))));
      if (isPrimaryHunter && world.resolveHunterComplaintsForAnimal) {
        world.resolveHunterComplaintsForAnimal(killedId, this, npcs || this._npcs || world._npcsRef);
      }

      // Violent Urge Sublimation ("Bloodlust Catharsis") — vents dark urges & restores psyche without stamping human homicide blood anchors!
      this.huntsCompleted = (this.huntsCompleted || 0) + 1;
      if ((this.darkUrge || 0) > 0) {
        this.darkUrge = Math.max(0, this.darkUrge - 0.25);
      }
      if ((this.pyroUrge || 0) > 0) {
        this.pyroUrge = Math.max(0, this.pyroUrge - 0.20);
      }
      if (this.adjustPsyche) {
        this.adjustPsyche(14);
      }
      this._bloodlustSatedUntil = world.tickCount + 1400;

      let space = this.freeCarrySpace();
      let baseMeat = isPrimaryHunter
        ? (killedKind === 'boar' ? 3 : 2)
        : ((killedKind === 'boar' || (toolDef.rank || 0) >= 2 || this.hasTrait('pathfinder')) ? 2 : 1);
      if (this.specialGuestId === 'clay_tonne') {
        baseMeat *= 2;
        if (npcs) {
          for (let gi = 0; gi < npcs.length; gi++) {
            const gn = npcs[gi];
            if (gn && gn !== this && gn.alive && gn.calling === 'Grove Tender' &&
                Math.abs(gn.x - killX) + Math.abs(gn.y - killY) <= 12 && gn.adjustTrust) {
              gn.adjustTrust(this.id, -0.20);
            }
          }
        }
      }
      const meatGain = Math.min(space, baseMeat);
      this.inventory.rawMeat = (this.inventory.rawMeat || 0) + meatGain;
      space -= meatGain;
      const hideGain = space > 0 ? 1 : 0;
      if (hideGain > 0) {
        this.inventory.rawHide = (this.inventory.rawHide || 0) + hideGain;
      }

      if (world.stats) {
        world.stats.hunts = (world.stats.hunts || 0) + 1;
        world.stats.wildGame = Math.max(0, (world.stats.wildGame || 1) - 1);
      }
      const emitLog = typeof log === 'function' ? log : world.log;

      // [Poacher] Unauthorized Hunting Crime Hook (private manor turf OR wilds hunted without Hunter leave!)
      if (poachedEstateId > 0 || isIllegalPoacher) {
        if (world.stats) world.stats.poachings = (world.stats.poachings || 0) + 1;
        const roster = npcs || this._npcs || world._npcsRef || [];
        const pEst = (poachedEstateId > 0 && world._estateById)
          ? world._estateById[poachedEstateId]
          : ((poachedEstateId > 0 && world.getEstateById) ? world.getEstateById(poachedEstateId) : null);
        const estTitle = poachedEstateId > 0
          ? ((pEst && pEst.isStoneManor)
            ? `Stone Manor #${poachedEstateId}`
            : (world.getEstateDisplayName ? world.getEstateDisplayName(poachedEstateId, npcs) : `Estate #${poachedEstateId}`))
          : 'the valley wilds';

        let witness = null;
        let bestWDist = 999;
        for (let wi = 0; wi < roster.length; wi++) {
          const wNpc = roster[wi];
          if (!wNpc || wNpc === this || !wNpc.alive || wNpc.isOffMapOrOut(world) || wNpc.isSleeping || wNpc.isImprisoned) continue;
          if (wNpc.getStage() === 'Child') continue;
          const wEst = (wNpc.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(wNpc.homeRoomId) : 0;
          const isOwnerOrWatch = (poachedEstateId > 0 && wEst === poachedEstateId) ||
            wNpc.calling === 'Watchman' || wNpc.calling === 'Hunter' || wNpc.geniusRole === 'Sleuth';
          if (!isOwnerOrWatch) continue;
          const sightRange = (this.getCrimeSightRanges ? (this.getCrimeSightRanges(world, killX, killY, wNpc).theftSight || 8) : 8) + 2;
          const wd = Math.abs(wNpc.x - killX) + Math.abs(wNpc.y - killY);
          if (wd <= sightRange && wd < bestWDist &&
              (wd <= 3 || !world.hasLineOfSight || world.hasLineOfSight(killX, killY, wNpc.x, wNpc.y))) {
            bestWDist = wd;
            witness = wNpc;
          }
        }

        if (Sim.Logger) {
          Sim.Logger.record('CRIME', `${this.name} [Poacher] poached a ${killedKind} on ${estTitle}${poachedEstateId > 0 ? ' turf' : ''} (${witness ? 'spotted by ' + witness.name : 'unseen'})`, {
            subtype: 'poaching',
            poacher: this.name,
            poacherId: this.id,
            animal: killedKind,
            estateId: poachedEstateId,
            isStoneManor: Boolean(pEst && pEst.isStoneManor),
            spotted: Boolean(witness),
            witness: witness ? witness.name : '',
            witnessId: witness ? witness.id : 0,
            pos: [killX, killY]
          }, world);
        }

        let poachVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette && (poachedEstateId > 0 || witness)) {
          const pv = Sim.DVR.recordVignette(world, {
            category: 'poaching',
            subtype: 'poaching',
            subMode: witness ? 'spotted' : 'stealth',
            badgeText: 'POACHING',
            targetProp: 'wild_game',
            headline: poachedEstateId > 0
              ? `Poaching: ${this.name} hunted ${killedKind} on ${estTitle} turf`
              : `Poaching: ${this.name} caught hunting ${killedKind} without leave`,
            x: killX,
            y: killY,
            actor: this,
            target: witness || null,
            weaponUsed: this.tool || 'stone_axe',
            stolenItems: `${killedKind} meat & hide`
          });
          if (pv) poachVigId = pv.id;
        }

        if (witness) {
          if (world.stats) world.stats.thefts = (world.stats.thefts || 0) + 1;
          this.witnessedThefts = (this.witnessedThefts || 0) + 1;
          this.caughtTheftTimer = 180;
          witness.adjustTrust(this.id, poachedEstateId > 0 ? -0.48 : -0.45);
          for (let ri = 0; ri < roster.length; ri++) {
            const rNpc = roster[ri];
            if (!rNpc || !rNpc.alive || rNpc === this || rNpc === witness) continue;
            if (poachedEstateId > 0) {
              const rEst = (rNpc.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(rNpc.homeRoomId) : 0;
              if (rEst === poachedEstateId) rNpc.adjustTrust(this.id, -0.42);
            } else if (witness.calling === 'Hunter' && rNpc.calling === 'Hunter') {
              rNpc.adjustTrust(this.id, -0.25);
            }
          }
          witness.say(
            poachedEstateId > 0
              ? `Poacher!! Get off ${estTitle}'s game, ${this.name}!`
              : `Poacher! Hunting without leave, ${this.name}!`,
            'danger', true,
            poachedEstateId > 0 ? 'Caught a poacher on private estate turf!' : 'Caught an unauthorized poacher!'
          );
          this.say('Easy—plenty of game in the woods!', 'danger', true);
          if (emitLog) {
            emitLog(
              poachedEstateId > 0
                ? `POACHING SPOTTED! ${witness.name} caught ${this.name} [Poacher] slaughtering a wild ${killedKind} inside ${estTitle}'s yard at (${killX},${killY})!`
                : `POACHING SPOTTED! ${witness.name} caught ${this.name} [Poacher] hunting a wild ${killedKind} without leave at (${killX},${killY})!`,
              'crime', { pos: [killX, killY], npcId: this.id, vignetteId: poachVigId }
            );
          }
          if (world.reportToWatch) {
            world.reportToWatch(witness, this, 'thief', killX, killY, roster, emitLog);
          }
          if (world._pillories && world._pillories.length > 0 &&
              !this.isImprisoned && !this.inPillory && !this.pendingPillory && world.initiateGaolArrest) {
            world.initiateGaolArrest(this, 1, 'poaching', witness, roster, log, { shortDetention: true, pilloryTicks: 420, arrestSubtype: 'poaching_arrest' });
          } else if (!witness.hasTrait('pacifist') && !witness.hasTrait('coward') && witness.geniusRole !== 'Sleuth' &&
              witness.hp >= 45 && witness.combatTargetId <= 0) {
            witness.combatTargetId = this.id;
            witness.combatTimer = 24;
            witness.isNonLethalBrawl = true;
            if (world.stats) world.stats.skirmishes = (world.stats.skirmishes || 0) + 1;
          }
        }
        this.action = `Poached wild ${killedKind}!`;
      } else {
        this.action = `Harvested wild ${killedKind}`;
        if (Math.random() < 0.35) {
          this.say(`Brought down a ${killedKind}—meat for the smokehouse and hide for leather!`, 'eureka', false);
        }
        if (emitLog && (world.stats.hunts <= 3 || world.stats.hunts % 6 === 0)) {
          emitLog(`HUNT: ${this.name} (${this.isCommonfolk ? 'Commoner' : (Sim.getCallingDisplayName ? Sim.getCallingDisplayName(this.calling) : this.calling)}) harvested a wild ${killedKind} at (${killX},${killY}) for raw meat & hide.`, 'life', { pos: [killX, killY], npcId: this.id });
        }
      }
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }

    if (this.moveToward(world, target.x, target.y)) {
      this.setActivityLock('wild_hunt', world.tickCount + 55, target.x, target.y, 'wild_hunt');
      this.action = this.isPrivatePoachingTurf(world, target.x, target.y, npcs) > 0
        ? `Stalking ${target.kind} on manor turf`
        : `Stalking wild ${target.kind}`;
      return true;
    }

    target.targetedById = 0;
    this._huntTargetId = 0;
    this.clearActivityLock('wild_hunt');
    this.setCd(Sim.CD.HUNT, world.tickCount + 55);
    return false;
  },

  // --- v2.0.3: TIMBER FISHING PIERS, WICKER FISH TRAPS & ANGLING ---

  tryBuildFishingDock(world, log = null) {
    if (!world || !world.grid) return false;
    let hasActiveShoals = false;
    if (world.fishShoals) {
      for (let si = 0; si < world.fishShoals.length; si++) {
        const sh = world.fishShoals[si];
        if (sh && sh.active && sh.stock >= 1) { hasActiveShoals = true; break; }
      }
    }
    if (!hasActiveShoals && (world._waterTileCount || 0) < 120) return false;
    if (this.calling !== 'Hunter' && this.calling !== 'Mason') return false;
    const T = Sim.CONFIG.TILES;
    const dockCap = Math.min(5, Math.max(hasActiveShoals ? 1 : 0, Math.floor((world._waterTileCount || 0) / 110)));
    const curDocks = (world._fishingDocks && world._fishingDocks.length) || 0;
    if (curDocks >= dockCap) return false;
    if ((this.inventory.wood || 0) < 2) {
      if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 2 - (this.inventory.wood || 0), 22)) return true;
      if (this.freeCarrySpace() >= 1 && this.seekAndHarvest(world, T.TREE, 'Cutting timber for fishing pier', log, true, 24)) return true;
      return false;
    }

    const ax = world.spawnAnchorX !== undefined ? world.spawnAnchorX : (world.w >> 1);
    const ay = world.spawnAnchorY !== undefined ? world.spawnAnchorY : (world.h >> 1);
    let best = null;
    let bestSc = -9999;

    const checkDockWater = (wx, wy, landX, landY) => {
      if (!world.inBounds(wx, wy) || world.grid[wy][wx].type !== T.WATER) return;
      if (world.isNearBridgeSpan && world.isNearBridgeSpan(wx, wy, 2)) return;
      if (world._fishingDocks) {
        for (let di = 0; di < world._fishingDocks.length; di++) {
          const dk = world._fishingDocks[di];
          const cd = Math.max(Math.abs(dk.x - wx), Math.abs(dk.y - wy));
          if (cd === 0) return;
          if (cd > 1 && cd < 7) return; // Either extend existing pier by 1 tile or start a new one >= 7 tiles away
        }
      }
      let shoalBonus = 0;
      if (world.fishShoals) {
        for (let si = 0; si < world.fishShoals.length; si++) {
          const sh = world.fishShoals[si];
          if (sh && sh.active && Math.max(Math.abs(sh.x - wx), Math.abs(sh.y - wy)) <= 3) {
            shoalBonus = 22;
            break;
          }
        }
      }
      const sc = shoalBonus + 50 - Math.hypot(wx - ax, wy - ay) * 0.65 - Math.abs(wx - this.x) * 0.25 - Math.abs(wy - this.y) * 0.25;
      if (sc > bestSc) {
        bestSc = sc;
        best = { wx, wy, landX, landY };
      }
    };

    const D4 = Sim.NPCHelpers.DIRS_4;
    if (world.fishShoals) {
      for (let si = 0; si < world.fishShoals.length; si++) {
        const sh = world.fishShoals[si];
        if (!sh || !sh.active) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const wx = sh.x + dx;
            const wy = sh.y + dy;
            if (!world.inBounds(wx, wy) || world.grid[wy][wx].type !== T.WATER) continue;
            for (let k = 0; k < 4; k++) {
              const lx = wx + D4[k][0];
              const ly = wy + D4[k][1];
              if (!world.inBounds(lx, ly)) continue;
              const lt = world.grid[ly][lx];
              if (!lt || lt.isIndoors || !lt.type.walkable || lt.type === T.WATER || world.isHardNaturalObstacle(lt.type)) continue;
              if (lt.type === T.FISHING_DOCK && curDocks >= 2) {
                // Allow extending a 1-tile pier to 2 tiles
                checkDockWater(wx, wy, lx, ly);
              } else if (lt.type !== T.WOOD_BRIDGE && lt.type !== T.STONE_BRIDGE) {
                checkDockWater(wx, wy, lx, ly);
              }
            }
          }
        }
      }
    }
    if (!best) return false;

    const d = Math.abs(best.wx - this.x) + Math.abs(best.wy - this.y);
    if (d <= 1) {
      world.setTile(best.wx, best.wy, T.FISHING_DOCK, null, this);
      this.inventory.wood -= 2;
      world._landCompDirty = true;
      this.action = 'Built timber fishing pier!';
      this.say('Built a timber pier for the shoals!', 'eureka', true);
      if (log) log(`${this.name} built a Timber Fishing Pier at (${best.wx},${best.wy}).`, 'build', { pos: [best.wx, best.wy], npcId: this.id });
      this._didStationaryWork = true;
      this.moveCooldown = 5;
      return true;
    }
    if (this.moveToward(world, best.landX, best.landY)) {
      this.action = 'Heading to build fishing pier';
      return true;
    }
    return false;
  },

  trySetOrCheckFishTrap(world, npcs, log = null, checkOnly = false) {
    if (!world || !world.grid || this.calling !== 'Hunter') return false;
    const T = Sim.CONFIG.TILES;
    const traps = world._fishTraps || [];

    // 1. Check any stocked friendly wicker fish trap
    if (this.freeCarrySpace() >= 1) {
      let bestTrap = null;
      let bestD = 999;
      for (let i = 0; i < traps.length; i++) {
        const tp = traps[i];
        if (!world.inBounds(tp.x, tp.y)) continue;
        const tile = world.grid[tp.y][tp.x];
        if (!tile || tile.type !== T.FISH_TRAP || !tile.fishTrap || (tile.fishTrap.rawFish || 0) <= 0) continue;
        const d = Math.abs(tp.x - this.x) + Math.abs(tp.y - this.y);
        if (d < bestD && d <= 96) { bestD = d; bestTrap = tp; }
      }
      if (bestTrap) {
        if (bestD <= 1) {
          const ft = world.grid[bestTrap.y][bestTrap.x].fishTrap;
          const take = Math.min(this.freeCarrySpace(), ft.rawFish || 0);
          if (take > 0) {
            ft.rawFish -= take;
            this.inventory.rawFish = (this.inventory.rawFish || 0) + take;
            this.fishCaught = (this.fishCaught || 0) + take;
            if (world.stats) world.stats.fishCatches = (world.stats.fishCatches || 0) + take;
            this.action = 'Checking wicker fish trap';
            this._didStationaryWork = true;
            this.moveCooldown = 3;
            return true;
          }
        } else if (this.moveAdjacentTo(world, bestTrap.x, bestTrap.y)) {
          this.action = 'Checking wicker fish trap';
          return true;
        }
      }
    }
    if (checkOnly) return false;

    // 2. Place a new wicker fish trap in shallow shoreline water near shoals
    const shoals = world.fishShoals || [];
    let hasActiveShoals = false;
    for (let si = 0; si < shoals.length; si++) {
      const sh = shoals[si];
      if (sh && sh.active && sh.stock >= 1) { hasActiveShoals = true; break; }
    }
    const trapCap = Math.min(4, Math.max(hasActiveShoals ? 1 : 0, Math.floor((world._waterTileCount || 0) / 130)));
    if (traps.length >= trapCap) return false;
    if ((this.inventory.wood || 0) < 2) {
      if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', 2 - (this.inventory.wood || 0), 22)) return true;
      if (this.freeCarrySpace() >= 1 && this.seekAndHarvest(world, T.TREE, 'Cutting willows for fish trap', log, true, 24)) return true;
      return false;
    }
    const D4 = Sim.NPCHelpers.DIRS_4;
    let best = null;
    let bestSc = -9999;
    // v2.9.4: Reuse locked fish-trap target so Hunters commit to finishing placement before patrolling
    if (this._actLockDomain === 'fish_trap' && world.tickCount < (this._actLockUntil || 0) &&
        this._fishTrapWx >= 0 && this._fishTrapWy >= 0 && this._fishTrapLx >= 0 && this._fishTrapLy >= 0) {
      if (world.inBounds(this._fishTrapWx, this._fishTrapWy) && world.inBounds(this._fishTrapLx, this._fishTrapLy)) {
        const wTileL = world.grid[this._fishTrapWy][this._fishTrapWx];
        const lTileL = world.grid[this._fishTrapLy][this._fishTrapLx];
        if (wTileL && wTileL.type === T.WATER && lTileL && !lTileL.isIndoors && lTileL.type.walkable &&
            lTileL.type !== T.WATER && !world.isHardNaturalObstacle(lTileL.type)) {
          best = { wx: this._fishTrapWx, wy: this._fishTrapWy, lx: this._fishTrapLx, ly: this._fishTrapLy };
        }
      }
      if (!best) {
        if (this.clearActivityLock) this.clearActivityLock('fish_trap');
        this._fishTrapWx = -1;
      }
    }
    if (!best) {
      for (let si = 0; si < shoals.length; si++) {
        const sh = shoals[si];
        if (!sh || !sh.active) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const wx = sh.x + dx;
            const wy = sh.y + dy;
            if (!world.inBounds(wx, wy) || world.grid[wy][wx].type !== T.WATER) continue;
            if (world.isNearBridgeSpan && world.isNearBridgeSpan(wx, wy, 2)) continue;
            let tooClose = false;
            for (let ti = 0; ti < traps.length; ti++) {
              if (Math.max(Math.abs(traps[ti].x - wx), Math.abs(traps[ti].y - wy)) < 5) { tooClose = true; break; }
            }
            if (tooClose) continue;
            for (let k = 0; k < 4; k++) {
              const lx = wx + D4[k][0];
              const ly = wy + D4[k][1];
              if (!world.inBounds(lx, ly)) continue;
              const lt = world.grid[ly][lx];
              if (!lt || lt.isIndoors || !lt.type.walkable || lt.type === T.WATER || world.isHardNaturalObstacle(lt.type)) continue;
              const sc = 40 - Math.abs(wx - this.x) * 0.4 - Math.abs(wy - this.y) * 0.4;
              if (sc > bestSc) { bestSc = sc; best = { wx, wy, lx, ly }; }
            }
          }
        }
      }
    }
    if (!best) return false;
    const d = Math.abs(best.wx - this.x) + Math.abs(best.wy - this.y);
    if (d <= 1) {
      world.setTile(best.wx, best.wy, T.FISH_TRAP, null, this);
      const tTile = world.grid[best.wy][best.wx];
      if (tTile.fishTrap) {
        tTile.fishTrap.ownerId = this.id;
        tTile.fishTrap.ownerName = this.name || '';
      }
      this.inventory.wood -= 2;
      world._landCompDirty = true;
      if (this.clearActivityLock) this.clearActivityLock('fish_trap');
      this._fishTrapWx = -1;
      this.action = 'Set wicker fish trap!';
      if (log) log(`${this.name} set a Wicker Fish Trap at (${best.wx},${best.wy}).`, 'build', { pos: [best.wx, best.wy], npcId: this.id });
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }
    if (this.moveToward(world, best.lx, best.ly)) {
      this._fishTrapWx = best.wx;
      this._fishTrapWy = best.wy;
      this._fishTrapLx = best.lx;
      this._fishTrapLy = best.ly;
      this._hunterPatrolTarget = null;
      if (this.setActivityLock) this.setActivityLock('fish_trap', world.tickCount + 80, best.lx, best.ly, 'Heading to set fish trap');
      this.action = 'Heading to set fish trap';
      return true;
    }
    if (this.clearActivityLock) this.clearActivityLock('fish_trap');
    this._fishTrapWx = -1;
    return false;
  },

  tryGoFishing(world, npcs, log = null) {
    if (!world || !world.fishShoals || this.isOffMapOrOut(world) || this.isImprisoned) return false;
    if (this.calling !== 'Hunter' || this.getStage() === 'Child' || this.freeCarrySpace() < 1) {
      this._fishCastX = -1;
      this._fishCastY = -1;
      return false;
    }
    const continuing = this._actLockDomain === 'fishing' && world.tickCount < (this._actLockUntil || 0);
    if (!continuing && this.onCd(Sim.CD.FISH, world.tickCount)) return false;

    const T = Sim.CONFIG.TILES;
    let shoal = this._fishShoalId > 0 && world.getFishShoalById ? world.getFishShoalById(this._fishShoalId) : null;
    if (shoal && shoal.stock < 1) shoal = null;

    const pickStandForShoal = (sh) => {
      let best = null;
      let bestSc = -9999;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const sx = sh.x + dx;
          const sy = sh.y + dy;
          if (!world.inBounds(sx, sy)) continue;
          const st = world.grid[sy][sx];
          if (!st || st.isIndoors || !st.type.walkable || st.type === T.WATER || world.isHardNaturalObstacle(st.type)) continue;
          if (st.type === T.WOOD_BRIDGE || st.type === T.STONE_BRIDGE) continue;
          const isPier = st.type === T.FISHING_DOCK;
          const d = Math.abs(sx - this.x) + Math.abs(sy - this.y);
          const sc = (isPier ? 25 : 0) - d;
          if (sc > bestSc) { bestSc = sc; best = { x: sx, y: sy, isPier }; }
        }
      }
      return best;
    };

    if (!shoal) {
      let bestSh = null;
      let bestSc = -9999;
      const maxDist = 115;
      for (let i = 0; i < world.fishShoals.length; i++) {
        const sh = world.fishShoals[i];
        if (!sh || !sh.active || sh.stock < 1) continue;
        const d = Math.abs(sh.x - this.x) + Math.abs(sh.y - this.y);
        if (d > maxDist) continue;
        const stand = pickStandForShoal(sh);
        if (!stand) continue;
        const sc = (stand.isPier ? 24 : 0) + sh.stock * 3 - d * 0.65;
        if (sc > bestSc) { bestSc = sc; bestSh = sh; }
      }
      shoal = bestSh;
    }
    if (!shoal) {
      this._fishShoalId = 0;
      this._fishCastX = -1;
      this._fishCastY = -1;
      this.clearActivityLock('fishing');
      this.setCd(Sim.CD.FISH, world.tickCount + 45);
      return false;
    }

    const stand = pickStandForShoal(shoal);
    if (!stand) {
      this._fishShoalId = 0;
      this._fishCastX = -1;
      this._fishCastY = -1;
      return false;
    }

    this._fishShoalId = shoal.id;
    const chebToShoal = Math.max(Math.abs(shoal.x - this.x), Math.abs(shoal.y - this.y));
    const curTile = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    const onPier = Boolean(curTile && curTile.type === T.FISHING_DOCK);
    if (chebToShoal <= 2 && curTile && curTile.type !== T.WATER && !curTile.isIndoors) {
      this._fishCastX = shoal.x;
      this._fishCastY = shoal.y;
      this._fishCastTicks = (this._fishCastTicks || 0) + 1;
      const hasRod = this.tool === 'fishing_rod';
      const castNeed = hasRod ? 4 : (onPier ? 5 : 6);
      this.setActivityLock('fishing', world.tickCount + 30, this.x, this.y, 'fishing');
      this.action = onPier
        ? (world.mapArchetype === 'lake_basin' ? 'Angling from lake pier' : 'Angling from timber pier')
        : 'Angling at water\'s edge';
      if (this._fishCastTicks >= castNeed) {
        this._fishCastTicks = 0;
        const maxCatch = (hasRod && Math.random() < 0.55) ? 2 : 1;
        const catchQty = Math.max(1, Math.min(maxCatch, Math.floor(shoal.stock), this.freeCarrySpace()));
        shoal.stock = Math.max(0, shoal.stock - catchQty);
        this.inventory.rawFish = (this.inventory.rawFish || 0) + catchQty;
        this.fishCaught = (this.fishCaught || 0) + catchQty;
        if (onPier && curTile) curTile.pierCatches = (curTile.pierCatches || 0) + catchQty;
        if (world.stats) world.stats.fishCatches = (world.stats.fishCatches || 0) + catchQty;
        this._fishCastX = -1;
        this._fishCastY = -1;
        this._fishShoalId = 0;
        this.clearActivityLock('fishing');
        this.setCd(Sim.CD.FISH, world.tickCount + 28);
        if (Math.random() < 0.25) {
          this.say(catchQty > 1 ? 'Fine brace of fish for the drying rack!' : 'Landed a fresh fish!', 'social', false);
        }
      }
      this._didStationaryWork = true;
      this.moveCooldown = 2;
      return true;
    }

    this._fishCastX = -1;
    this._fishCastY = -1;
    if (this.moveToward(world, stand.x, stand.y)) {
      this.setActivityLock('fishing', world.tickCount + 45, stand.x, stand.y, 'fishing');
      this.action = stand.isPier ? 'Heading to fishing pier' : 'Heading to shore to fish';
      return true;
    }
    this._fishShoalId = 0;
    this.clearActivityLock('fishing');
    this.setCd(Sim.CD.FISH, world.tickCount + 50);
    return false;
  },

  tryEmergencyEatFromInventory(world = null, sit = null, isReflex = false) {
    if (this.hunger >= 25) return false;
    const inv = this.inventory;
    if (!inv || Sim.NPCHelpers.countEdibleFood(inv) <= 0) return false;
    const w = world || this._world;
    const stage = this.getStage ? this.getStage() : 'Adult';
    let ate = false;
    if ((inv.smokedMeat || 0) > 0) {
      inv.smokedMeat = Math.max(0, inv.smokedMeat - 1);
      this.hunger = Math.min(100, this.hunger + 58);
      if (this.adjustPsyche) this.adjustPsyche(10);
      if (stage === 'Child') this.childhoodNutritionScore = Math.min(2.5, (this.childhoodNutritionScore || 0) + 0.16);
      this.action = 'Eating emergency smoked meat';
      ate = true;
    } else if ((inv.smokedFish || 0) > 0) {
      inv.smokedFish = Math.max(0, inv.smokedFish - 1);
      this.hunger = Math.min(100, this.hunger + 54);
      if (this.adjustPsyche) this.adjustPsyche(9);
      if (stage === 'Child') this.childhoodNutritionScore = Math.min(2.5, (this.childhoodNutritionScore || 0) + 0.14);
      this.action = 'Eating emergency smoked fish';
      ate = true;
    } else if ((inv.grain || 0) > 0) {
      inv.grain = Math.max(0, inv.grain - 1);
      this.hunger = Math.min(100, this.hunger + 50);
      if (this.adjustPsyche) this.adjustPsyche(6.5);
      if (stage === 'Child') this.childhoodNutritionScore = Math.min(2.5, (this.childhoodNutritionScore || 0) + 0.08);
      this.action = 'Eating emergency grain';
      ate = true;
    } else if ((inv.rations || 0) > 0) {
      inv.rations = Math.max(0, inv.rations - 1);
      this.hunger = Math.min(100, this.hunger + 44);
      if (this.adjustPsyche) this.adjustPsyche(4.0);
      this.action = 'Eating emergency ration';
      ate = true;
    } else if ((inv.berries || 0) > 0) {
      inv.berries = Math.max(0, inv.berries - 1);
      this.hunger = Math.min(100, this.hunger + 34);
      if (this.psyche < 75 && this.adjustPsyche) this.adjustPsyche(2.0);
      this.action = 'Eating emergency berries';
      ate = true;
    }
    if (!ate) return false;
    this.isSleeping = false;
    if (!isReflex) {
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      if (w && w.trySeedBerryBush && Math.random() < 0.015) {
        w.trySeedBerryBush(this.x, this.y, this.hasTrait && this.hasTrait('green_thumb'));
      }
    }
    return true;
  },

  // v3.0.0 / v3.1.2: Unspecialized Villager (Commonfolk & graduated Main Cast) labor & logistics pool
  stepCommonfolkLaborPool(world, npcs, log = null) {
    if (!world || this.calling !== 'Villager' || this.geniusRole) return false;
    if ((this._foodDeliveryTargetId || 0) > 0 && this._errandDomain === 'family_care' && world.tickCount < (this._errandUntil || 0)) return false;
    if (this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.isCondemned || this.inPillory) return false;
    if (this.inArenaBoutId > 0 || this.entPropId > 0) return false;
    if (this.getStage && this.getStage() === 'Child') return false;
    // Priority 0: Survival needs first
    if (this.hunger < 38 || this.warmth < 36 || this.hp < 45 || this.warmingUpIndoors) return false;
    if (this.shouldStaySheltered && this.shouldStaySheltered(world)) return false;
    if (this.situation && this.situation.dangerNearby) return false;
    const isNightOwl = this.hasTrait('night_owl');
    const isWorkaholic = this.hasTrait('workaholic');
    const isSlothful = this.hasTrait('slothful');
    const isFleet = this.hasTrait('fleet_footed');
    const isSalvager = this.hasTrait('salvager');
    if (isNightOwl) {
      if (world.hour >= 6.0 && world.hour < 14.0) return false;
    } else if (isWorkaholic) {
      if (world.hour < 5.0 || world.hour >= 20.5) return false;
    } else if (isSlothful) {
      if (world.hour < 7.0 || world.hour >= 16.5) return false;
    } else if (world.hour < 5.5 || world.hour >= 18.5) {
      return false;
    }
    if (isSlothful && !this._cfHaulDomain && ((world.tickCount + this.id * 17) % 10) < 3) {
      return false;
    }
    const foremanNpc = (world.getSectorManagerNpc) ? world.getSectorManagerNpc('industry', npcs) : null;
    const foremanWorkBoost = Boolean(foremanNpc && foremanNpc.hasTrait && (foremanNpc.hasTrait('workaholic') || foremanNpc.hasTrait('silver_tongued')));
    const haulCd = Math.max(1, (isWorkaholic ? 2 : (isSlothful ? 4 : 3)) - (isFleet ? 1 : 0) - (foremanWorkBoost ? 1 : 0));
    if (foremanNpc && foremanNpc.hasTrait && foremanNpc.hasTrait('workaholic') && !foremanNpc.hasTrait('silver_tongued') &&
        (world.tickCount % 280) === (this.id % 280) && this.adjustPsyche) {
      this.adjustPsyche(-1, 'personal');
    }

    const T = Sim.CONFIG.TILES;
    const clearHaul = () => {
      this._cfHaulDomain = '';
      this._cfHaulMat = '';
      this._cfHaulTargetX = -1;
      this._cfHaulTargetY = -1;
      this._cfHaulSiteKey = '';
      this._cfHaulUntil = 0;
    };

    // v3.0.1 / v3.4.2: Honor active gather/haul commitment (75–80t) so villagers don't ping-pong between timber, stone, and berries
    if (this._cfHaulDomain && world.tickCount < (this._cfHaulUntil || 0)) {
      if ((this._cfHaulDomain === 'site_gather_stone' || this._cfHaulDomain === 'site_gather_wood' ||
           this._cfHaulDomain === 'depot_gather_stone' || this._cfHaulDomain === 'depot_gather_wood') &&
          this._cfHaulMat && this.freeCarrySpace() >= 1 && (this.inventory[this._cfHaulMat] || 0) < 5) {
        const gMat = this._cfHaulMat;
        const isSite = this._cfHaulDomain.startsWith('site_');
        if (gMat === 'stone' && this.tool !== 'none' &&
            this.seekAndHarvest(world, T.STONE_NODE, isSite ? 'Quarrying stone for construction site' : 'Quarrying stone for village depot', log, false, 40)) {
          return true;
        }
        if (gMat === 'wood' &&
            this.seekAndHarvest(world, T.TREE, isSite ? 'Cutting timber for construction site' : 'Cutting timber for village depot', log, true, 32)) {
          return true;
        }
      } else if (this._cfHaulDomain === 'depot_gather_berry' && world.season !== 'Winter' &&
                 this.freeCarrySpace() >= 1 && (this.inventory.berries || 0) < 5) {
        if (this.seekAndHarvest(world, T.BERRY_BUSH, 'Foraging berries for village depot', log, false, 18)) {
          return true;
        }
      } else if (this._cfHaulDomain === 'site_delivery' && this._cfHaulMat &&
                 (this.inventory[this._cfHaulMat] || 0) >= 1 &&
                 world.inBounds(this._cfHaulTargetX, this._cfHaulTargetY)) {
        const dSite = Math.abs(this._cfHaulTargetX - this.x) + Math.abs(this._cfHaulTargetY - this.y);
        if (dSite > 2 && (this.moveAdjacentTo(world, this._cfHaulTargetX, this._cfHaulTargetY) ||
                          this.moveToward(world, this._cfHaulTargetX, this._cfHaulTargetY))) {
          this.action = this._cfHaulMat === 'stone' ? 'Hauling stone to construction site' : 'Hauling timber to construction site';
          return true;
        }
      }
      clearHaul();
    }

    const storedStoneEarly = world.getVillageStoredStone ? world.getVillageStoredStone() : ((world.stats && world.stats.storedStone) || 0);
    let hasStoneSite = Boolean(world.gaolProject || world.tavernProject || world.mootHallProject || world.guildhallProject);
    if (!hasStoneSite && Array.isArray(world.constructionJobs)) {
      for (let sj = 0; sj < world.constructionJobs.length; sj++) {
        if (world.constructionJobs[sj] && world.constructionJobs[sj].useStone) { hasStoneSite = true; break; }
      }
    }
    const stoneUrgent = storedStoneEarly < 18 || hasStoneSite;

    // Priority 1a: Deliver wood/stone to active staked residential & civic blueprints
    let targetSite = null;
    let targetMat = '';
    let bestSiteScore = -99999;
    const considerSite = (site, isCivic, basePrio) => {
      if (!site || !world.inBounds(site.x0, site.y0)) return;
      const sx = site.doorX >= 0 ? site.doorX : (site.x0 + (site.w >> 1));
      const sy = site.doorY >= 0 ? site.doorY : (site.y0 + (site.h >> 1));
      if (world.isTileUnlocked && !world.isTileUnlocked(sx, sy)) return;
      if (this.isTargetBlacklisted && this.isTargetBlacklisted(world, sx, sy)) return;
      const need = world.countSiteRemainingMaterials ? world.countSiteRemainingMaterials(site, isCivic) : null;
      if (!need) return;
      const wantStone = Math.min(need.stone, 12) - (site.stagedStone || 0);
      const wantWood = Math.min(need.wood, 12) - (site.stagedWood || 0);
      let mat = '';
      if (wantStone > 0 && ((this.inventory.stone || 0) >= 1 || this.tool !== 'none' || storedStoneEarly > 0 || !this.hasTrait('pacifist'))) {
        mat = 'stone';
      } else if (wantWood > 0) {
        mat = 'wood';
      } else if (wantStone > 0) {
        mat = 'stone';
      }
      if (!mat) return;
      const carryBonus = (this.inventory[mat] || 0) >= 1 ? 28 : 0;
      const stoneBoost = (mat === 'stone' && stoneUrgent) ? 16 : 0;
      const d = Math.abs(sx - this.x) + Math.abs(sy - this.y);
      const dirMult = world.getDirectivePriorityMult
        ? Math.max(
            isCivic ? world.getDirectivePriorityMult('industry', 'FINISH_CIVIC') : 1.0,
            mat === 'stone' ? world.getDirectivePriorityMult('industry', 'QUARRY_STONE') : world.getDirectivePriorityMult('industry', 'CHOP_TIMBER')
          )
        : 1.0;
      const sc = (basePrio + carryBonus + stoneBoost) * dirMult - d * 0.45;
      if (sc > bestSiteScore) {
        bestSiteScore = sc;
        targetSite = site;
        targetMat = mat;
      }
    };

    if (Array.isArray(world.constructionJobs)) {
      for (let i = 0; i < world.constructionJobs.length; i++) {
        const j = world.constructionJobs[i];
        if (!j) continue;
        considerSite(j, false, j.isRepair ? 95 : (j.isAnnex ? 32 : 72));
      }
    }
    if (world.boardingHallProject) considerSite(world.boardingHallProject, true, 92);
    if (world.gaolProject) considerSite(world.gaolProject, true, 105);
    if (world.tavernProject) considerSite(world.tavernProject, true, 102);
    if (world.mootHallProject) considerSite(world.mootHallProject, true, 108);
    if (world.guildhallProject) considerSite(world.guildhallProject, true, 104);

    if (targetSite && targetMat) {
      const tx = targetSite.doorX >= 0 ? targetSite.doorX : (targetSite.x0 + (targetSite.w >> 1));
      const ty = targetSite.doorY >= 0 ? targetSite.doorY : (targetSite.y0 + (targetSite.h >> 1));
      const carried = this.inventory[targetMat] || 0;
      if (carried >= 1) {
        const d = Math.abs(tx - this.x) + Math.abs(ty - this.y);
        if (d <= 2) {
          const sKey = targetMat === 'stone' ? 'stagedStone' : 'stagedWood';
          targetSite[sKey] = (targetSite[sKey] || 0) + carried;
          targetSite.lastProgressTick = world.tickCount;
          this.inventory[targetMat] = 0;
          clearHaul();
          this.action = targetMat === 'stone' ? 'Delivered stone to construction site' : 'Delivered timber to construction site';
          this._didStationaryWork = true;
          this.moveCooldown = haulCd;
          return true;
        }
        if (this.moveAdjacentTo(world, tx, ty) || this.moveToward(world, tx, ty)) {
          this._cfHaulDomain = 'site_delivery';
          this._cfHaulMat = targetMat;
          this._cfHaulTargetX = tx;
          this._cfHaulTargetY = ty;
          this._cfHaulUntil = world.tickCount + 90;
          this.action = targetMat === 'stone' ? 'Hauling stone to construction site' : 'Hauling timber to construction site';
          return true;
        }
        if (this.blacklistTarget) this.blacklistTarget(world, tx, ty, 120);
        clearHaul();
      } else if (this.freeCarrySpace() >= 1) {
        if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, targetMat, Math.min(3, this.freeCarrySpace()), 28)) {
          this._cfHaulDomain = 'site_fetch';
          this._cfHaulMat = targetMat;
          this._cfHaulTargetX = tx;
          this._cfHaulTargetY = ty;
          this._cfHaulUntil = world.tickCount + 90;
          return true;
        }
        if (targetMat === 'wood' && this.seekAndHarvest(world, T.TREE, 'Cutting timber for construction site', log, true, 32)) {
          this._cfHaulDomain = 'site_gather_wood';
          this._cfHaulMat = 'wood';
          this._cfHaulTargetX = tx;
          this._cfHaulTargetY = ty;
          this._cfHaulUntil = world.tickCount + 80;
          return true;
        }
        if (targetMat === 'stone') {
          if (this.tool === 'none' && !this.hasTrait('pacifist') && this.tryCraftTool && this.tryCraftTool(world, log)) return true;
          if (this.tool !== 'none' && this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for construction site', log, false, 40)) {
            this._cfHaulDomain = 'site_gather_stone';
            this._cfHaulMat = 'stone';
            this._cfHaulTargetX = tx;
            this._cfHaulTargetY = ty;
            this._cfHaulUntil = world.tickCount + 80;
            return true;
          }
        }
      }
    }

    // Priority 1b: Supply ore/wood fuel to active Smithy bloomery/foundry
    if (world._bloomeries && world._bloomeries.length > 0) {
      for (let bi = 0; bi < world._bloomeries.length; bi++) {
        const br = world._bloomeries[bi];
        if (!br || !world.inBounds(br.x, br.y)) continue;
        const bt = world.grid[br.y][br.x];
        if (!bt || bt.frontierLocked || bt.onFire || (bt.type !== T.BLOOMERY && bt.type !== T.GRANITE_FOUNDRY)) continue;
        if (world.isTileUnlocked && !world.isTileUnlocked(br.x, br.y)) continue;
        if (!bt.forgeStock) bt.forgeStock = { ore: 0, wood: 0, ingot: 0, curedLeather: 0 };
        const needOre = (bt.forgeStock.ore || 0) < 6;
        const needFuel = (bt.forgeStock.wood || 0) < 6;
        if (!needOre && !needFuel) continue;
        const fMat = (needOre && ((this.inventory.ore || 0) >= 1 || this.tool !== 'none')) ? 'ore' : (needFuel ? 'wood' : '');
        if (!fMat) continue;
        const dF = Math.abs(br.x - this.x) + Math.abs(br.y - this.y);
        if ((this.inventory[fMat] || 0) >= 1) {
          if (dF <= 2) {
            const give = this.inventory[fMat];
            bt.forgeStock[fMat] = (bt.forgeStock[fMat] || 0) + give;
            this.inventory[fMat] = 0;
            this.action = fMat === 'ore' ? 'Delivered ore to Smithy' : 'Delivered fuel to Smithy';
            this._didStationaryWork = true;
            this.moveCooldown = haulCd;
            return true;
          }
          if (this.moveAdjacentTo(world, br.x, br.y)) {
            this.action = fMat === 'ore' ? 'Hauling ore to Smithy' : 'Hauling fuel to Smithy';
            return true;
          }
        } else if (this.freeCarrySpace() >= 1) {
          if (fMat === 'ore' && this.tool !== 'none' && this.seekAndHarvest(world, T.IRON_ORE, 'Mining ore for Smithy', log, false)) return true;
          if (fMat === 'wood') {
            if (this.withdrawMaterialFromStorage && this.withdrawMaterialFromStorage(world, 'wood', Math.min(2, this.freeCarrySpace()), 24)) return true;
            if (this.seekAndHarvest(world, T.TREE, 'Cutting fuel for Smithy', log, true)) return true;
          }
        }
      }
    }

    // v3.1.0: Salvagers prioritize debris/clear-zone & ruined foundation reclamation ahead of routine food hauling
    if (isSalvager) {
      if (world._clearTileCount > 0 && this.stepClearMarkedTile && this.stepClearMarkedTile(world, npcs, log)) {
        return true;
      }
      if (((world.abandonedSites && world.abandonedSites.length > 0) || (world._derelictEstateCount || 0) > 0) &&
          this.stepSalvagerDuty && this.stepSalvagerDuty(world, npcs, log)) {
        return true;
      }
    }

    // Priority 2: Bulk food hauling (cured rations/smoked meat/fish, grain, berries) to Granaries / Silos / Storehouses
    const keepFood = this.hunger < 72 ? 1 : 0;
    const invR = this.inventory.rations || 0;
    const invSM = this.inventory.smokedMeat || 0;
    const invSF = this.inventory.smokedFish || 0;
    const invG = this.inventory.grain || 0;
    const invB = this.inventory.berries || 0;
    const hasSurplusFood = (invR + invSM + invSF) >= (2 + keepFood) || invG >= (2 + keepFood) || invB >= (3 + keepFood);
    const stores = world._storageTiles || [];

    if (hasSurplusFood && stores.length > 0) {
      let bestStore = null;
      let bestSD = 9999;
      for (let i = 0; i < stores.length; i++) {
        const ref = stores[i];
        if (!ref || !world.inBounds(ref.x, ref.y)) continue;
        const st = world.grid[ref.y][ref.x];
        if (!st || !st.storage || st.onFire || st.isIndoors) continue;
        const stTp = st.type;
        if (stTp !== T.GRAIN_SILO && stTp !== T.STOREHOUSE && stTp !== T.STONE_GRANARY && stTp !== T.WOOD_CRATE) continue;
        const used = world.getStorageUsed ? world.getStorageUsed(st.storage) : 0;
        const cap = stTp.cap || 30;
        if (used >= cap) continue;
        const d = Math.abs(ref.x - this.x) + Math.abs(ref.y - this.y);
        const siloBonus = (invG >= 2 && stTp === T.GRAIN_SILO) ? -14 : (stTp === T.STOREHOUSE ? -6 : (stTp === T.STONE_GRANARY ? -4 : 0));
        if (d + siloBonus < bestSD) { bestSD = d + siloBonus; bestStore = ref; }
      }
      if (bestStore) {
        const d = Math.abs(bestStore.x - this.x) + Math.abs(bestStore.y - this.y);
        if (d <= 1) {
          const stTile = world.grid[bestStore.y][bestStore.x];
          const st = stTile.storage;
          const cap = stTile.type.cap || 30;
          let space = Math.max(0, cap - (world.getStorageUsed ? world.getStorageUsed(st) : 0));
          let remKeep = keepFood;
          const depositKey = (key) => {
            if (space <= 0) return;
            const have = this.inventory[key] || 0;
            const hold = Math.min(have, remKeep);
            remKeep -= hold;
            const give = Math.min(space, Math.max(0, have - hold));
            if (give > 0) {
              st[key] = (st[key] || 0) + give;
              this.inventory[key] -= give;
              space -= give;
            }
          };
          depositKey('grain');
          depositKey('smokedMeat');
          depositKey('smokedFish');
          depositKey('rations');
          depositKey('berries');
          st.lastCheckedTick = world.tickCount;
          this.action = 'Stocked village food depot';
          this._didStationaryWork = true;
          this.moveCooldown = haulCd;
          return true;
        }
        if (this.moveAdjacentTo(world, bestStore.x, bestStore.y)) {
          this.action = 'Hauling food to village depot';
          return true;
        }
      }
    }

    // Collect cured food from outdoor Drying Racks to bring to Granaries/Storehouses
    if (this.freeCarrySpace() >= 2 && stores.length > 0) {
      let hasDepotRoom = false;
      for (let i = 0; i < stores.length; i++) {
        const ref = stores[i];
        if (!ref || !world.inBounds(ref.x, ref.y)) continue;
        const st = world.grid[ref.y][ref.x];
        if (!st || !st.storage || st.onFire || st.isIndoors) continue;
        if (st.type !== T.STOREHOUSE && st.type !== T.STONE_GRANARY && st.type !== T.WOOD_CRATE) continue;
        const used = world.getStorageUsed ? world.getStorageUsed(st.storage) : 0;
        if (used + 2 <= (st.type.cap || 30)) { hasDepotRoom = true; break; }
      }
      if (hasDepotRoom) {
        let bestRack = null;
        let bestRD = 9999;
        for (let i = 0; i < stores.length; i++) {
          const ref = stores[i];
          if (!ref || !world.inBounds(ref.x, ref.y)) continue;
          const rt = world.grid[ref.y][ref.x];
          if (!rt || !rt.storage || rt.onFire || rt.type !== T.DRYING_RACK) continue;
          const cured = (rt.storage.rations || 0) + (rt.storage.smokedMeat || 0) + (rt.storage.smokedFish || 0);
          if (cured < 2) continue;
          const d = Math.abs(ref.x - this.x) + Math.abs(ref.y - this.y);
          if (d < bestRD) { bestRD = d; bestRack = ref; }
        }
        if (bestRack) {
          if (bestRD <= 1) {
            const rst = world.grid[bestRack.y][bestRack.x].storage;
            let room = this.freeCarrySpace();
            const takeKey = (key) => {
              if (room <= 0) return;
              const take = Math.min(room, rst[key] || 0);
              if (take > 0) {
                rst[key] -= take;
                this.inventory[key] = (this.inventory[key] || 0) + take;
                room -= take;
              }
            };
            takeKey('smokedMeat');
            takeKey('smokedFish');
            takeKey('rations');
            rst.lastCheckedTick = world.tickCount;
            this.action = 'Collecting cured food from rack';
            this._didStationaryWork = true;
            this.moveCooldown = haulCd;
            return true;
          }
          if (this.moveAdjacentTo(world, bestRack.x, bestRack.y)) {
            this.action = 'Heading to collect cured food';
            return true;
          }
        }
      }
    }

    // Priority 3: Debris / Clear-Zone upkeep, salvage, and cobble roads
    if (world._clearTileCount > 0 && this.stepClearMarkedTile && this.stepClearMarkedTile(world, npcs, log)) {
      return true;
    }
    if (((world.abandonedSites && world.abandonedSites.length > 0) || (world._derelictEstateCount || 0) > 0) &&
        this.stepSalvagerDuty && this.stepSalvagerDuty(world, npcs, log)) {
      return true;
    }
    if (this.tryPaveCobbleRoad && this.tryPaveCobbleRoad(world, npcs, log)) {
      return true;
    }

    // Priority 4: Depot replenishment gathering (elevate stone quarrying above routine berry foraging!)
    const alivePop = (world.stats && world.stats.alive) || 12;
    const storedFood = world.getVillageStoredFood ? world.getVillageStoredFood() : ((world.stats && (world.stats.storedFood || 0)) || 0);
    const storedWoodNow = world.getVillageStoredWood ? world.getVillageStoredWood() : ((world.stats && world.stats.storedWood) || 0);
    if (isSlothful && storedFood >= alivePop && storedStoneEarly >= 8 && storedWoodNow >= 8) {
      return false;
    }
    const rawStoredBerries = (world.stats && world.stats.storedBerries) || 0;
    const berrySurplusHigh = rawStoredBerries > 120;
    const quarryDirMult = world.getDirectivePriorityMult ? world.getDirectivePriorityMult('industry', 'QUARRY_STONE') : 1.0;
    const chopDirMult = world.getDirectivePriorityMult ? world.getDirectivePriorityMult('industry', 'CHOP_TIMBER') : 1.0;
    // Active QUARRY_STONE directive (2.5x) prioritizes quarrying ahead of routine berry foraging!
    if (quarryDirMult > 1.5 && this.freeCarrySpace() >= 2) {
      if (this.tool === 'none' && storedStoneEarly < 20 && !this.hasTrait('pacifist') && this.tryCraftTool && this.tryCraftTool(world, log)) return true;
      if (this.tool !== 'none' && this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone [Foreman directive]', log, false, 44)) return true;
    }
    if (chopDirMult > 1.5 && this.freeCarrySpace() >= 2) {
      if (this.seekAndHarvest(world, T.TREE, 'Cutting timber [Foreman directive]', log, true, 36)) return true;
    }
    const foodTight = !berrySurplusHigh && storedFood < Math.max(18, alivePop * 1.6);
    if (foodTight && world.season !== 'Winter' && this.freeCarrySpace() >= 2) {
      if (this.seekAndHarvest(world, T.BERRY_BUSH, 'Foraging berries for village depot', log, false, 18)) {
        this._cfHaulDomain = 'depot_gather_berry';
        this._cfHaulMat = 'berries';
        this._cfHaulUntil = world.tickCount + 75;
        return true;
      }
    }
    const stoneTarget = berrySurplusHigh ? (hasStoneSite ? 36 : 24) : (hasStoneSite ? 28 : 20);
    if (storedStoneEarly < stoneTarget && this.freeCarrySpace() >= 2) {
      if (this.tool === 'none' && storedStoneEarly < 16 && !this.hasTrait('pacifist') && this.tryCraftTool && this.tryCraftTool(world, log)) return true;
      if (this.tool !== 'none' && this.seekAndHarvest(world, T.STONE_NODE, 'Quarrying stone for village depot', log, false, 40)) {
        this._cfHaulDomain = 'depot_gather_stone';
        this._cfHaulMat = 'stone';
        this._cfHaulUntil = world.tickCount + 75;
        return true;
      }
    }
    const storedWood = world.getVillageStoredWood ? world.getVillageStoredWood() : ((world.stats && world.stats.storedWood) || 0);
    const woodTarget = berrySurplusHigh ? 24 : 18;
    if (storedWood < woodTarget && this.freeCarrySpace() >= 2) {
      if (this.seekAndHarvest(world, T.TREE, 'Cutting timber for village depot', log, true, 32)) {
        this._cfHaulDomain = 'depot_gather_wood';
        this._cfHaulMat = 'wood';
        this._cfHaulUntil = world.tickCount + 75;
        return true;
      }
    }
    if (!berrySurplusHigh && storedFood < Math.max(24, alivePop * 2.5) && world.season !== 'Winter' && this.freeCarrySpace() >= 2) {
      if (this.seekAndHarvest(world, T.BERRY_BUSH, 'Foraging berries for village depot', log, false, 18)) {
        this._cfHaulDomain = 'depot_gather_berry';
        this._cfHaulMat = 'berries';
        this._cfHaulUntil = world.tickCount + 75;
        return true;
      }
    }
    return false;
  }
  });
})();
