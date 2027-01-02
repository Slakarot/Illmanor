// src/npc_social.js — Courtship, Kinship, Childhood, Rumors, Leisure & Memorial Cairns
(() => {
  const { DIRS_4, DIRS_8 } = Sim.NPCHelpers;
  const _socialCompatBuf = {
    frictionCount: 0,
    affinityCount: 0,
    trustDelta: 0,
    frictionA: '',
    frictionB: '',
    affinityA: '',
    affinityB: ''
  };
  const _nearPropIdx = new Int16Array(10);
  const _nearPropDist = new Int16Array(10);
  const MOOT_FORECOURT_OFFSETS = [
    [-2, 1], [2, 1], [-1, 1], [1, 1],
    [-2, 2], [2, 2], [-1, 2], [1, 2], [0, 2],
    [-3, 1], [3, 1], [-3, 2], [3, 2],
    [-2, 3], [2, 3], [-1, 3], [1, 3], [0, 3],
    [-3, 3], [3, 3]
  ];

  const SOCIAL_BARKS_WINTER_PREP = Object.freeze([
    'Winter is coming—stock the pantry and woodpile!',
    'Autumn breeze... time to hoard firewood.'
  ]);
  const SOCIAL_BARKS_TAVERN_DRINK = Object.freeze([
    'To hearth, kin, and questionable life choices!',
    "One more mug and I'm spilling everything.",
    'Bartender, pour another before I remember my chores.',
    'To hearth and kin—a fine pour!'
  ]);
  const SOCIAL_BARKS_TAVERN_DRY = Object.freeze([
    'Kegs are dry? Truly the darkest timeline.',
    'Kegs are dry, but the Mead Hall fire is still warm!'
  ]);
  const SOCIAL_BARKS_QUIET = Object.freeze([
    'Quiet day—don\'t jinx it.',
    'Living the dream. Well, a mildly damp dream.',
    'Same mud, different day.'
  ]);
  // v2.9.1: Deterministic Living Park bark pools (zero Math.random())
  const PARK_BARKS_BENCH = Object.freeze([
    'Finally, a decent spot to rest my boots.',
    'My back appreciates whoever built this bench.',
    'Five minutes of peace. Just five.'
  ]);
  const PARK_BARKS_BENCH_CHAT = Object.freeze([
    'Lovely spot for a breather, isn\'t it?',
    'Better out here than listening to the council argue.',
    'Quiet enough to hear the fountain today.'
  ]);
  const PARK_BARKS_FOUNTAIN = Object.freeze([
    'Nice stonework on this fountain.',
    'Cool mist—not bad for the valley.'
  ]);
  const PARK_BARKS_FOUNTAIN_WISH = Object.freeze([
    'Tossed a coin for a mild winter.',
    'Make a wish... maybe fewer brawls this week.'
  ]);
  const PARK_BARKS_STATUE = Object.freeze([
    'Looks a bit taller in stone than I remember.',
    'Makes the square feel like a real town.'
  ]);
  const PARK_BARKS_FLOWERS = Object.freeze([
    'Someone actually kept the weeds out of these.',
    'A bit of color does wonders around here.'
  ]);
  const SOCIAL_BARKS_AWKWARD = Object.freeze([
    'Easy... just passing through.',
    'Pretend I didn\'t see that.'
  ]);
  const SOCIAL_BARKS_DROUGHT = Object.freeze([
    'This is fine. Everything is definitely fine.',
    'Dry heatwave... one stray spark could light the woods.'
  ]);
  const SOCIAL_BARKS_TOMATO_THROW = Object.freeze([
    'Heads up!',
    'Fresh from the garden, right to the forehead!',
    'Special delivery!'
  ]);
  Object.assign(Sim.NPC.prototype, {
  isMarriageEligible() {
    if (this.isSpecialGuest || this.isUndead) return false;
    return this.getStage() === 'Adult' &&
           this.ageDays >= (Sim.CONFIG.AGE_MARRIAGE || 14) &&
           !this.isCondemned;
  },

  getLivingPartner(npcs) {
    const pid = this.partnerId || (this.bondStage === 3 ? this.bondPartnerId : 0);
    if (!pid || !npcs) return null;
    const p = npcs[pid - 1];
    if (!p || !p.alive) {
      if (p && !p.alive && !this.latePartnerName) this.latePartnerName = p.name;
      this.partnerId = 0;
      if (this.bondStage === 3 && this.bondPartnerId === pid) {
        this.bondStage = 0;
        this.bondPartnerId = 0;
        this.bondDevotion = 0;
        this.bondStrain = 0;
      }
      return null;
    }
    return p;
  },

  getPairChemistry(other) {
    if (!other || !this.hasTrait || !other.hasTrait) return 0;
    let score = 0;
    const pos = ['caretaker', 'workaholic', 'green_thumb', 'loyal', 'peacemaker', 'festive'];
    for (let i = 0; i < pos.length; i++) {
      const t = pos[i];
      if (this.hasTrait(t)) score += 0.10;
      if (other.hasTrait(t)) score += 0.10;
    }
    const friction = ['glutton', 'homewrecker', 'bloodthirsty'];
    const order = ['inquisitor', 'stoic', 'loyal', 'peacemaker', 'ascetic'];
    for (let i = 0; i < friction.length; i++) {
      const f = friction[i];
      for (let j = 0; j < order.length; j++) {
        const o = order[j];
        if ((this.hasTrait(f) && other.hasTrait(o)) || (other.hasTrait(f) && this.hasTrait(o))) {
          score -= 0.22;
        }
      }
    }
    if (this.hasTrait('stoic') && other.hasTrait('stoic')) score += 0.15;
    if ((this.hasTrait('festive') && other.hasTrait('gossip')) || (other.hasTrait('festive') && this.hasTrait('gossip'))) score += 0.15;
    if ((this.hasTrait('workaholic') && other.hasTrait('master_mason')) || (other.hasTrait('workaholic') && this.hasTrait('master_mason'))) score += 0.15;
    return Math.max(-1.0, Math.min(1.0, score));
  },

  getPairCommitmentProfile(other) {
    const dayTicks = Sim.CONFIG.TICKS_PER_DAY || 840;
    const a = Math.min(this.id || 0, (other && other.id) || 0);
    const b = Math.max(this.id || 0, (other && other.id) || 0);
    const h = ((((a * 2654435761) ^ (b * 2246822519)) >>> 0) % 1000) / 1000;
    let trustShift = 0;
    let dayShift = 0;
    if (this.hasTrait('festive') || this.hasTrait('gossip') || (other && (other.hasTrait('festive') || other.hasTrait('gossip')))) {
      trustShift -= 0.05;
      dayShift -= 0.25;
    }
    if (this.hasTrait('stoic') || this.hasTrait('paranoid') || this.hasTrait('workaholic') ||
        (other && (other.hasTrait('stoic') || other.hasTrait('paranoid') || other.hasTrait('workaholic')))) {
      trustShift += 0.06;
      dayShift += 0.45;
    }
    const clampT = (v) => Math.max(0.22, Math.min(0.86, v));
    const clampCourt = (v) => Math.max(Math.round(2.0 * dayTicks), Math.min(Math.round(3.5 * dayTicks), Math.round(v)));
    const clampBetroth = (v) => Math.max(Math.round(1.5 * dayTicks), Math.min(Math.round(2.5 * dayTicks), Math.round(v)));
    return {
      courtTrust: clampT(0.28 + h * 0.14 + trustShift),
      betrothTrust: clampT(0.45 + h * 0.18 + trustShift),
      swornTrust: clampT(0.60 + h * 0.18 + trustShift),
      minCourtTicks: clampCourt((2.0 + h * 1.2 + dayShift * 0.8) * dayTicks),
      minBetrothTicks: clampBetroth((1.5 + h * 0.8 + dayShift * 0.4) * dayTicks),
      ceremonySpacing: 600 + (((a * 37 + b * 53) & 0xFF) % 241)
    };
  },

  hasPrivateResidentialRoom(world, partner) {
    if (!world || !partner) return false;
    const checkOne = (n) => {
      if (!n || n.homeRoomId <= 0) return false;
      const rm = world.getRoomById ? world.getRoomById(n.homeRoomId) : null;
      if (!rm) return !n.isCommonfolk;
      return !rm.isBoardingHallRoom && !(world.isCustodyRoom ? world.isCustodyRoom(rm) : rm.isGaolRoom) && !rm.isTavernRoom && !rm.isMootRoom;
    };
    return checkOne(this) || checkOne(partner);
  },

  hasHouseholdReadinessForBond(world, partner) {
    if (!world || !partner) return false;
    if (!this.hasPrivateResidentialRoom(world, partner)) return false;
    const cf = Sim.NPCHelpers.countEdibleFood;
    const pocket = cf(this.inventory) + cf(partner.inventory);
    let storedFood = Math.max(
      this.situation ? ((this.situation.campRations || 0) + (this.situation.campRawBerries || 0)) : 0,
      partner.situation ? ((partner.situation.campRations || 0) + (partner.situation.campRawBerries || 0)) : 0
    );
    if (pocket + storedFood < 6 && world._storageTiles && world._storageTiles.length > 0) {
      const anchorX = this.homeRoomId > 0 && this.houseX >= 0 ? this.houseX : (partner.homeRoomId > 0 && partner.houseX >= 0 ? partner.houseX : this.x);
      const anchorY = this.homeRoomId > 0 && this.houseY >= 0 ? this.houseY : (partner.homeRoomId > 0 && partner.houseY >= 0 ? partner.houseY : this.y);
      const list = world._storageTiles;
      let localStored = 0;
      for (let i = 0; i < list.length; i++) {
        const ref = list[i];
        if (!ref) continue;
        const sx = ref.x;
        const sy = ref.y;
        if (Math.abs(sx - anchorX) + Math.abs(sy - anchorY) > 18) continue;
        const t = world.inBounds(sx, sy) ? world.grid[sy][sx] : null;
        if (!t || t.onFire || !t.storage) continue;
        if (!this.isFriendlyStorage || this.isFriendlyStorage(world, t, sx, sy)) {
          localStored += cf(t.storage);
          if (pocket + localStored >= 6) break;
        }
      }
      if (localStored > storedFood) storedFood = localStored;
    }
    return (pocket + storedFood) >= 6;
  },

  migrateCommonfolkPartnerToEstate(world, npcs, partner, log = null, allowPromote = false) {
    if (!world || !partner || this.isCommonfolk === partner.isCommonfolk) return false;
    const mc = this.isCommonfolk ? partner : this;
    const cf = this.isCommonfolk ? this : partner;
    if (mc.homeRoomId <= 0) return false;
    const mcRm = world.getRoomById ? world.getRoomById(mc.homeRoomId) : null;
    if (mcRm && (mcRm.isBoardingHallRoom || (world.isCustodyRoom ? world.isCustodyRoom(mcRm) : mcRm.isGaolRoom))) return false;
    if (cf.inLodging && cf.exitBoardingLodging) {
      cf.exitBoardingLodging(world, true);
    }
    cf.lodgingEstateId = 0;
    cf.homeRoomId = mc.homeRoomId;
    cf.houseX = mc.houseX;
    cf.houseY = mc.houseY;
    cf.homeX = mcRm ? mcRm.cx : mc.homeX;
    cf.homeY = mcRm ? mcRm.cy : mc.homeY;
    cf.homeProject = null;
    cf.bedX = -1;
    cf.bedY = -1;
    if (cf.syncHomeRoom) cf.syncHomeRoom(world);
    world._estateResCacheTick = -999;
    if (allowPromote) {
      const pyrMar = world.getPopulationPyramid ? world.getPopulationPyramid(npcs) : { mainCastAdults: 0 };
      if (pyrMar.mainCastAdults < 18) {
        if (cf.promoteFromCommonfolk) {
          cf.promoteFromCommonfolk(world, `married ${mc.name}`, log);
        } else {
          cf.isCommonfolk = false;
        }
      }
    }
    return true;
  },

  stepBondMaintenance(world, npcs) {
    if (!world || !npcs) return;
    if (this.bondPartnerId > 0) {
      const p = npcs[this.bondPartnerId - 1];
      if (!p || !p.alive || p.isOffMap || p.isExiled) {
        if (p && !p.alive && this.bondStage === 3 && !this.latePartnerName) this.latePartnerName = p.name;
        this.bondStage = 0;
        this.bondPartnerId = 0;
        this.bondDevotion = 0;
        this.bondStrain = 0;
        if (this.partnerId > 0 && (!p || this.partnerId === p.id)) this.partnerId = 0;
        return;
      }
      if (this.bondStage === 3) {
        const chem = this.getPairChemistry(p);
        const sameEst = Boolean(this.homeRoomId > 0 && p.homeRoomId > 0 && world.areRoomsInSameEstate && world.areRoomsInSameEstate(this.homeRoomId, p.homeRoomId));
        if (this.hunger >= 45 && this.warmth >= 45 && sameEst) {
          this.bondDevotion = Math.min(100, (this.bondDevotion || 0) + 0.9);
        }
        if (chem > 0.15 || this.hasTrait('caretaker') || this.hasTrait('workaholic') || this.hasTrait('green_thumb') || this.hasTrait('loyal')) {
          this.bondDevotion = Math.min(100, (this.bondDevotion || 0) + 0.5);
        }
        let strainDelta = 0;
        if (this.hunger < 32 || this.warmth < 32) strainDelta += 1.8;
        if (this.homeRoomId <= 0) strainDelta += 1.4;
        if (p.isImprisoned) strainDelta += 2.0;
        if (chem < -0.20) strainDelta += 1.2;
        if (strainDelta === 0 && sameEst) strainDelta = -0.6;
        this.bondStrain = Math.max(0, Math.min(100, (this.bondStrain || 0) + strainDelta));
        if (strainDelta < 0 && (this._affairProgress || 0) > 0) {
          this._affairProgress = Math.max(0, (this._affairProgress || 0) - 1);
          if (this._affairProgress === 0) {
            this._affairTargetId = 0;
            this._affairLastTick = 0;
          }
        }
      }
    } else if (this.bondStage > 0) {
      this.bondStage = 0;
      this.bondDevotion = 0;
      this.bondStrain = 0;
    }
  },

  applySharedHearthSynergy(world, npcs) {
    if (!world || !npcs || this.bondStage !== 3 || !this.partnerId) return false;
    const p = npcs[this.partnerId - 1];
    if (!p || !p.alive || p.isSleeping || p.isOffMapOrOut(world)) return false;
    if (Math.abs(p.x - this.x) + Math.abs(p.y - this.y) > 5) return false;
    if (this.isInSameIndoorRoomAs && !this.isInSameIndoorRoomAs(world, p.x, p.y)) return false;
    this.fun = Math.min(100, (this.fun ?? 65) + 0.45);
    this.bondDevotion = Math.min(100, (this.bondDevotion || 0) + 0.45);
    this.bondStrain = Math.max(0, (this.bondStrain || 0) - 0.55);
    if (this.bondStrain < 35 && (this._affairProgress || 0) > 0) {
      this._affairProgress = Math.max(0, (this._affairProgress || 0) - 1);
      if (this._affairProgress === 0) {
        this._affairTargetId = 0;
        this._affairLastTick = 0;
      }
    }
    return true;
  },

  notifySwornPartnerOfAttack(world, npcs, attacker, severity = 'assault') {
    if (!world || !npcs || !attacker || attacker === this) return false;
    if (this.bondStage !== 3 || !this.partnerId) return false;
    const sp = npcs[this.partnerId - 1];
    if (!sp || !sp.alive || sp === attacker || sp.isOffMapOrOut(world) || sp.isImprisoned) return false;
    const isMurder = severity === 'murder';
    sp.adjustTrust(attacker.id, isMurder ? -0.95 : -0.55);
    if (isMurder) {
      sp.vendettaTargetId = attacker.id;
      sp.bondStage = 0;
      sp.bondPartnerId = 0;
      sp.partnerId = 0;
      if (!sp.latePartnerName) sp.latePartnerName = this.name;
      sp.addJournal(world, `Vowed vengeance against ${attacker.name} for slaying ${this.name}`);
      if (sp.say) sp.say(`You murdered ${this.name}, ${attacker.name}!! I will never forget this!`, 'danger', true);
    } else if (!sp.isSleeping && !sp.hasTrait('pacifist') && !sp.hasTrait('coward') &&
               (Math.abs(sp.x - this.x) + Math.abs(sp.y - this.y)) <= 12 && sp.combatTargetId <= 0) {
      sp.combatTargetId = attacker.id;
      sp.combatTimer = 28;
      sp.isNonLethalBrawl = !attacker.isExiled;
      if (sp.say) sp.say(`Hands off ${this.name}!!`, 'danger', true, 'Rallied to defend Sworn Partner!');
    }
    return true;
  },

  gossipNearFire(npcs, log) {
    if (this.isOffMapOrOut(this._world)) return;
    const isGossip = this.hasTrait('gossip') || this.calling === 'Hearth Priest';
    // Doomsayer preaches dread around hearths during blizzards, droughts, or active murder panics!
    if (this.hasTrait('doomsayer') && this._world &&
        (this._world.weather === 'Snow' || this._world.weather === 'Drought' || this._world.activeCases.length > 0) &&
        Math.random() < 0.28) {
      let spooked = 0;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || o.isOffMapOrOut(this._world) || o.isImprisoned || o.hasTrait('stoic')) continue;
        if (Math.abs(o.x - this.x) + Math.abs(o.y - this.y) <= 5) {
          o.anxiousTimer = Math.max(o.anxiousTimer, 155);
          spooked++;
        }
      }
      if (spooked > 0 && this.thoughtCooldown <= 0) {
        this.say(
          this._world.activeCases.length > 0
            ? 'I promise you, we have a cold-blooded killer in our village'
            : 'Bitter omen on the wind... famine and frost come for us all!',
          'danger',
          false,
          'Preached dread around the hearth!'
        );
      }
    }

    // Active unsolved murder cases dominate hearth whispers & Salem paranoia!
    if (this._world && this._world.activeCases.length > 0 && Math.random() < (isGossip ? 0.72 : 0.45)) {
      if (this.spreadMurderGossip(this._world, npcs)) return;
    }

    const isElder = this.getStage() === 'Elder';
    const baseRate = isElder ? 0.42 : 0.20;
    if (Math.random() > (isGossip ? Math.min(0.75, baseRate * 2.0) : baseRate)) return;
    const teachRange = isElder ? 4 : 3;
    const boost = isElder ? 0.56 : 0.28;
    const ratioGate = isElder ? 0.88 : 0.70;
    const prefix = isElder ? 'Elder wisdom: ' : '';

    for (let i = 0; i < npcs.length; i++) {
      const other = npcs[i];
      if (!other || other === this || other.isOffMapOrOut(this._world) || other.isImprisoned) continue;
      const dist = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
      if (dist <= teachRange) {
        if (this.memory.fireFear > 0.42 && other.memory.fireFear < this.memory.fireFear * ratioGate) {
          other.memory.fireFear = Math.min(1.0, other.memory.fireFear + boost);
          this.memory.lessonsShared++;
          this.adjustTrust(other.id, 0.08);
          other.adjustTrust(this.id, 0.08);
          if (this.adjustPsyche) this.adjustPsyche(3.0);
          if (other.adjustPsyche) other.adjustPsyche(2.5);
          if (this.adjustFun) this.adjustFun(3);
          if (other.adjustFun) other.adjustFun(3);
          this.say(`${prefix}keep wood clear of fire, ${other.name}!`, 'social', true, 'Keep wood clear of fire!');
          other.say('Good call, noted!', 'eureka', true);
          log(`${this.name}${isElder ? ' (Elder)' : ''} taught ${other.name} around the fire about flammable walls!`, 'build', { pos: [this.x, this.y], npcId: this.id });
          return;
        }
        if (this.memory.spoilAwareness > 0.42 && other.memory.spoilAwareness < this.memory.spoilAwareness * ratioGate) {
          other.memory.spoilAwareness = Math.min(1.0, other.memory.spoilAwareness + boost);
          this.memory.lessonsShared++;
          this.adjustTrust(other.id, 0.08);
          other.adjustTrust(this.id, 0.08);
          if (this.adjustPsyche) this.adjustPsyche(3.0);
          if (other.adjustPsyche) other.adjustPsyche(2.5);
          if (this.adjustFun) this.adjustFun(3);
          if (other.adjustFun) other.adjustFun(3);
          this.say(`${prefix}dry berries by the fire, ${other.name}!`, 'social', true, 'Dry berries by the fire!');
          other.say('Smart—dried rations!', 'eureka', true);
          log(`${this.name}${isElder ? ' (Elder)' : ''} taught ${other.name} how to cure berries before they spoil!`, 'build', { pos: [this.x, this.y], npcId: this.id });
          return;
        }
        if (this.memory.rotAwareness > 0.42 && other.memory.rotAwareness < this.memory.rotAwareness * ratioGate) {
          other.memory.rotAwareness = Math.min(1.0, other.memory.rotAwareness + boost);
          this.memory.lessonsShared++;
          this.adjustTrust(other.id, 0.08);
          other.adjustTrust(this.id, 0.08);
          if (this.adjustPsyche) this.adjustPsyche(3.0);
          if (other.adjustPsyche) other.adjustPsyche(2.5);
          if (this.adjustFun) this.adjustFun(3);
          if (other.adjustFun) other.adjustFun(3);
          this.say(`${prefix}damp wood rots—use stone, ${other.name}.`, 'social', true, 'Damp wood rots—use stone.');
          return;
        }
        if (this.memory.coldFear > 0.42 && other.memory.coldFear < this.memory.coldFear * ratioGate) {
          other.memory.coldFear = Math.min(1.0, other.memory.coldFear + (isElder ? 0.50 : 0.25));
          this.memory.lessonsShared++;
          this.adjustTrust(other.id, 0.08);
          other.adjustTrust(this.id, 0.08);
          if (this.adjustPsyche) this.adjustPsyche(3.0);
          if (other.adjustPsyche) other.adjustPsyche(2.5);
          if (this.adjustFun) this.adjustFun(3);
          if (other.adjustFun) other.adjustFun(3);
          this.say(`${prefix}stock firewood before sunset!`, 'social', true, 'Stock firewood before sunset!');
          return;
        }
      }
    }
  },

  stepChildhood(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return;
    const T = Sim.CONFIG.TILES;
    // Youth never loiter inside Commoners' Boarding Halls
    const curChTile = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    if (curChTile && curChTile.isIndoors && curChTile.roomId > 0 && world.rooms &&
        world.rooms[curChTile.roomId - 1] && world.rooms[curChTile.roomId - 1].isBoardingHallRoom) {
      if (this.stepExitIndoorsFirst(world, 'Heading outside to play')) return;
    }

    // v2.4.1 / v2.5.1 / v2.9.6f Starving Child Override (hunger < 15 strictly breaks snow shelter!)
    if (this.hunger < 25) {
      if (this.hunger < 15) {
        this._shelteringIndoors = false;
        this._indoorDwellUntil = 0;
        this._emptyGranaryBackoffUntil = 0;
        this.warmingUpIndoors = false;
        this._warmingUp = false;
        if (Sim.NPCHelpers.countEdibleFood(this.inventory) === 0 && this.freeCarrySpace() <= 0) {
          if (this.inventory.wood > 0) this.inventory.wood--;
          else if (this.inventory.stone > 0) this.inventory.stone--;
          else if ((this.inventory.ore || 0) > 0) this.inventory.ore--;
        }
      }
      if (this.consumeCarriedMeal && this.consumeCarriedMeal(world, this.situation, false)) return;
      if (this.tryEmergencyEatFromInventory && this.tryEmergencyEatFromInventory(world, this.situation, false)) return;
      if (this.withdrawFoodFromStorage && this.withdrawFoodFromStorage(world)) return;
      if ((this.hunger < 15 || this.warmth >= 28) && this.seekAndHarvest && this.seekAndHarvest(world, T.BERRY_BUSH, 'Foraging berries', log, this.hunger >= 15, this.hunger < 15 ? 24 : 16)) return;
    }

    // Deposit any extra picked berries into camp storage if holding > 2
    if (this.inventory.berries > 2) {
      const store = this.findNearestReachableStorage(world, 10, (tile) => {
        if (tile.isIndoors && tile.roomId > 0 && world.rooms && world.rooms[tile.roomId - 1] &&
            world.rooms[tile.roomId - 1].isBoardingHallRoom) return false;
        const st = tile.storage;
        return world.getStorageUsed(st) < tile.type.cap;
      });
      if (store) {
        const d = Math.abs(store.x - this.x) + Math.abs(store.y - this.y);
        if (d <= 1) {
          const tile = world.grid[store.y][store.x];
          tile.storage.berries++;
          this.inventory.berries--;
          this.action = 'Helping stash berries';
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return;
        }
        if (this.moveToward(world, store.x, store.y)) {
          this.action = 'Bringing berries to camp';
          return;
        }
        this.blacklistTarget(world, store.x, store.y, 150);
      }
    }

    // v1.1.9: Town Alert ("Exile Spotted!") — Youth immediately hurry indoors!
    if (world.tickCount < (this._exileShelterUntil || 0) && this.stepShelterFromExileAlert) {
      if (this.stepShelterFromExileAlert(world)) return;
    }

    // Retreat into family home during Rain, Snow, or late night (using verified walkable & reachable interior/bed tiles — NEVER raw houseX/Y wall/hearth tiles!)
    if (this.homeRoomId > 0) {
      if (!world.inBounds(this.houseX, this.houseY) || !this.isPassableForPath(world.grid[this.houseY][this.houseX])) {
        this.syncHomeRoom(world);
      }
      const inSleep = this.isSleepHour(world);
      if (inSleep && this.hunger >= 48 && this.warmth >= 48) {
        if (Sim.CD && Sim.CD.CHILD_SHELTER !== undefined && this.extendCd) {
          this.extendCd(Sim.CD.CHILD_SHELTER, world.tickCount + 65);
        }
        if (this.stepNightSleep(world, npcs, log)) return;
      }
      const cur = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
      const insideEstate = Boolean(cur && cur.isIndoors && !Sim.isAnyDoorTile(cur.type) && this.isInMyEstate(world, cur.roomId));
      const holdingIndoorDwell = insideEstate && world.tickCount < (this._indoorDwellUntil || 0);
      const lethalWeather = world.weather === 'Snow' || world.ambientTemp <= 0;
      const coldOrStorm = world.weather === 'Rain' || lethalWeather || world.ambientTemp <= 2;
      const onShelterCd = Boolean(Sim.CD && Sim.CD.CHILD_SHELTER !== undefined && this.onCd && this.onCd(Sim.CD.CHILD_SHELTER, world.tickCount));
      if (this.hunger >= 15 && (coldOrStorm || inSleep || holdingIndoorDwell || (insideEstate && onShelterCd))) {
        if (!insideEstate) {
          // v1.1.6 / v2.4.1: Respect shelter hysteresis so Youth don't U-turn at the doorway
          const urgentChildShelter = inSleep || this.warmth < 42 || lethalWeather;
          if (urgentChildShelter || world.tickCount >= (this._outdoorCommitUntil || 0)) {
            const homeDest = this.findHomeTile(world, inSleep ? 'sleep' : 'shelter');
            if (homeDest && this.moveToward(world, homeDest.x, homeDest.y)) {
              this._indoorDwellUntil = Math.max(this._indoorDwellUntil || 0, world.tickCount + 75);
              if (Sim.CD && Sim.CD.CHILD_SHELTER !== undefined && this.extendCd) {
                this.extendCd(Sim.CD.CHILD_SHELTER, world.tickCount + 75);
              }
              this._shadowTargetId = 0;
              this.action = 'Running inside family home';
              return;
            }
          }
        } else {
          if (coldOrStorm || inSleep) {
            this._indoorDwellUntil = Math.max(this._indoorDwellUntil || 0, world.tickCount + 65);
            if (Sim.CD && Sim.CD.CHILD_SHELTER !== undefined && this.extendCd) {
              this.extendCd(Sim.CD.CHILD_SHELTER, world.tickCount + 65);
            }
          }
          if (this.stepIndoorHomeLife(world, npcs, log)) {
            return;
          }
          // Anti-ping-pong fallback: remain calmly indoors instead of falling through to outdoor shadowing!
          this.action = lethalWeather ? 'Sheltering indoors from snow' : 'Sheltering inside family home';
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return;
        }
      }
    }

    // Stay near safety of home or campfires (with hysteresis + shadow cooldown so Youth never ping-pong!)
    let tetherAnchorX = -1;
    let tetherAnchorY = -1;
    let tetherMaxDist = 10;
    if (this.homeRoomId > 0) {
      const homeDest = this.findHomeTile(world, 'shelter');
      if (homeDest) {
        tetherAnchorX = homeDest.x;
        tetherAnchorY = homeDest.y;
        tetherMaxDist = 10;
        const homeDist = Math.abs(homeDest.x - this.x) + Math.abs(homeDest.y - this.y);
        if (homeDist > 12 && world.tickCount >= (this._outdoorCommitUntil || 0)) {
          this._returnNearHomeUntil = world.tickCount + 36;
          this._shadowTargetId = 0;
          this._shadowCooldownUntil = Math.max(this._shadowCooldownUntil || 0, world.tickCount + 45);
        } else if (homeDist <= 5) {
          this._returnNearHomeUntil = 0;
        }
        if (homeDist > 5 && world.tickCount < (this._returnNearHomeUntil || 0)) {
          if (this.moveToward(world, homeDest.x, homeDest.y)) {
            this.action = 'Staying near family home';
            return;
          }
        }
      }
    } else {
      const camp = this.findNearestReachableTile(world, T.CAMPFIRE, 18);
      if (camp) {
        tetherAnchorX = camp.x;
        tetherAnchorY = camp.y;
        tetherMaxDist = 7;
        const campDist = Math.abs(camp.x - this.x) + Math.abs(camp.y - this.y);
        if (campDist > 9) {
          this._returnNearCampUntil = world.tickCount + 36;
          this._shadowTargetId = 0;
          this._shadowCooldownUntil = Math.max(this._shadowCooldownUntil || 0, world.tickCount + 55);
        } else if (campDist <= 4) {
          this._returnNearCampUntil = 0;
        }
        if (campDist > 4 && world.tickCount < (this._returnNearCampUntil || 0)) {
          if (this.moveToward(world, camp.x, camp.y)) {
            this.action = 'Staying close to camp';
            return;
          }
        }
      }
    }

    // Find a nearby Elder (preferred) or Adult mentor to shadow & learn from (locked for 50 ticks so Youth don't flip-flop!)
    // v2.4.1: Block shadowing outdoor adults in lethal freezing snow when the child is sheltered indoors!
    const chTileNow = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    const lethalSnowNow = world.weather === 'Snow' || world.ambientTemp <= 0;
    const childShelteredNow = Boolean(
      (chTileNow && chTileNow.isIndoors) ||
      (Sim.CD && Sim.CD.CHILD_SHELTER !== undefined && this.onCd && this.onCd(Sim.CD.CHILD_SHELTER, world.tickCount))
    );
    const isMentorSafeInWeather = (m) => {
      if (!lethalSnowNow || !childShelteredNow) return true;
      const mt = (m && world.inBounds(m.x, m.y)) ? world.grid[m.y][m.x] : null;
      return Boolean(mt && mt.isIndoors);
    };

    const isWithinTether = (m) => {
      if (tetherAnchorX < 0 || !m) return true;
      return (Math.abs(m.x - tetherAnchorX) + Math.abs(m.y - tetherAnchorY)) <= tetherMaxDist;
    };

    let mentor = null;
    if (this._shadowTargetId > 0 && world.tickCount < (this._shadowUntil || 0)) {
      const lockedM = npcs[this._shadowTargetId - 1];
      if (lockedM && !lockedM.isOffMapOrOut(world) && !lockedM.isImprisoned && !lockedM.isCondemned && !lockedM.isExiled &&
          lockedM.getStage() !== 'Child' && isMentorSafeInWeather(lockedM) && isWithinTether(lockedM) &&
          (Math.abs(lockedM.x - this.x) + Math.abs(lockedM.y - this.y)) <= 12) {
        mentor = lockedM;
      } else {
        this._shadowTargetId = 0;
      }
    }
    if (!mentor && world.tickCount >= (this._shadowCooldownUntil || 0)) {
      let bestScore = -1;
      for (let i = 0; i < npcs.length; i++) {
        const other = npcs[i];
        if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned || other.isCondemned || other.isExiled) continue;
        const stg = other.getStage();
        if (stg === 'Child') continue;
        if (!isMentorSafeInWeather(other) || !isWithinTether(other)) continue;
        const d = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
        if (d > 8) continue;
        const knowledge = other.memory.fireFear + other.memory.coldFear + other.memory.rotAwareness + other.memory.spoilAwareness;
        const score = (stg === 'Elder' ? 4 : 1.5) + knowledge - d * 0.25;
        if (score > bestScore) {
          bestScore = score;
          mentor = other;
        }
      }
      if (mentor) {
        this._shadowTargetId = mentor.id;
        this._shadowUntil = world.tickCount + 50;
      }
    }

    if (mentor) {
      const d = Math.abs(mentor.x - this.x) + Math.abs(mentor.y - this.y);
      if (d > 2) {
        if (this.moveToward(world, mentor.x, mentor.y)) {
          this.action = `Shadowing ${mentor.name}`;
          return;
        }
      } else {
        this.action = `Learning from ${mentor.name}`;
        this._didStationaryWork = true;
        this.mentorshipScore = Math.min(1.5, (this.mentorshipScore || 0) + 0.006);
        if (mentor.geniusRole === 'Cultivator') {
          this.cultivatorLessons = Math.min(1.5, (this.cultivatorLessons || 0) + 0.010);
        } else if (mentor.geniusRole === 'Sleuth') {
          this.sleuthLessons = Math.min(3.5, (this.sleuthLessons || 0) + 0.022);
        } else if (mentor.geniusRole === 'Blacksmith') {
          this.blacksmithLessons = Math.min(3.5, (this.blacksmithLessons || 0) + 0.022);
        }
        const isElder = mentor.getStage() === 'Elder';
        const rate = isElder ? 0.36 : 0.18;
        if (Math.random() < rate) {
          const gain = isElder ? 0.18 : 0.09;
          let learned = false;
          if (mentor.memory.fireFear > this.memory.fireFear + 0.08) {
            this.memory.fireFear = Math.min(mentor.memory.fireFear, this.memory.fireFear + gain);
            learned = true;
          }
          if (mentor.memory.spoilAwareness > this.memory.spoilAwareness + 0.08) {
            this.memory.spoilAwareness = Math.min(mentor.memory.spoilAwareness, this.memory.spoilAwareness + gain);
            learned = true;
          }
          if (mentor.memory.rotAwareness > this.memory.rotAwareness + 0.08) {
            this.memory.rotAwareness = Math.min(mentor.memory.rotAwareness, this.memory.rotAwareness + gain);
            learned = true;
          }
          if (mentor.memory.coldFear > this.memory.coldFear + 0.08) {
            this.memory.coldFear = Math.min(mentor.memory.coldFear, this.memory.coldFear + gain);
            learned = true;
          }
          if (learned) {
            this.adjustTrust(mentor.id, 0.04);
            mentor.adjustTrust(this.id, 0.04);
            if (Math.random() < 0.22) {
              mentor.memory.lessonsShared++;
              this.say(`Watching how ${mentor.name} works!`, 'social', false, 'Watching how a mentor works!');
            }
          }
        }
        this.moveCooldown = 4;
        return;
      }
    }

    // Occasionally pick nearby berries around camp (only when not actively shadowing a mentor!)
    if (!(this._shadowTargetId > 0 && world.tickCount < (this._shadowUntil || 0)) &&
        this.freeCarrySpace() > 0 && this.campHasStorageRoom(world) && Math.random() < 0.25) {
      if (this.seekAndHarvest(world, T.BERRY_BUSH, 'Picking berries near camp', log, true, 6)) return;
    }

    this.wander(world, npcs, log);
  },

  stepElderMentorship(world, npcs, log) {
    if (this.isOffMapOrOut(world) || this.hasActiveWorkErrand(world)) return false;
    const T = Sim.CONFIG.TILES;
    const curHere = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    if (curHere && !curHere.isIndoors && (this.warmth < 35 || (world.ambientTemp < 0 && curHere.temp < 16))) {
      return false;
    }
    let camp = this.findNearestReachableTile(world, T.HEARTH, 14, (t) => world.isFireLit ? world.isFireLit(t) : t.fuel > 0);
    if (!camp) camp = this.findNearestReachableTile(world, T.CAMPFIRE, 16, (t) => world.isFireLit ? world.isFireLit(t) : t.fuel > 0);
    if (!camp) {
      if (world.inBounds(this.x, this.y) && world.grid[this.y][this.x].isIndoors && this.stepExitIndoorsFirst(world, 'Stepping outside to mentor')) {
        return true;
      }
      return false;
    }

    const dist = Math.abs(camp.x - this.x) + Math.abs(camp.y - this.y);
    if (dist > 2) {
      if (!this.moveAdjacentTo(world, camp.x, camp.y)) return false;
      this.action = 'Returning to hearth to mentor';
      return true;
    }

    const fireTile = world.grid[camp.y][camp.x];
    if (fireTile.fuel < 110 && this.inventory.wood > 0) {
      this.inventory.wood--;
      fireTile.fuel += 95;
      if (fireTile.type === T.HEARTH) fireTile.temp = 240;
      this.action = 'Tending the camp hearth';
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }

    this.action = 'Sharing elder wisdom by fire';
    this._didStationaryWork = true;
    if (this.adjustPsyche && world.tickCount % 12 === 0) this.adjustPsyche(3.0);
    this.gossipNearFire(npcs, log);
    this.moveCooldown = 4;
    return true;
  },

  mergeHouseholds(world, npcs, partner, log = null, opts = null) {
    if (!partner || partner === this || partner.isOffMapOrOut(world) || partner.isImprisoned || this.isOffMapOrOut(world)) return;
    // v1.9.0d Strict Monogamy: refuse bigamous overwrite of any living spouse!
    const myCurSpouse = this.getLivingPartner(npcs);
    const partnerCurSpouse = partner.getLivingPartner(npcs);
    if ((myCurSpouse && myCurSpouse !== partner) || (partnerCurSpouse && partnerCurSpouse !== this)) return;
    const prevClan1 = this.clanId || 0;
    const prevClan2 = partner.clanId || 0;
    const newlyBonded = this.partnerId !== partner.id || partner.partnerId !== this.id || this.bondStage !== 3 || partner.bondStage !== 3;
    // v2.2.1a Structural Guard: NO code path may set Sworn Bond / partnerId without completing the 3-stage arc (Betrothed -> Sworn)!
    if (newlyBonded) {
      if (opts && opts.syncOnly) return;
      if (this.bondStage !== 2 || partner.bondStage !== 2 ||
          this.bondPartnerId !== partner.id || partner.bondPartnerId !== this.id) {
        return;
      }
    }
    this.partnerId = partner.id;
    partner.partnerId = this.id;
    this.bondStage = 3;
    partner.bondStage = 3;
    this.bondPartnerId = partner.id;
    partner.bondPartnerId = this.id;
    if (newlyBonded) {
      const hTicks = (Sim.CONFIG.TICKS_PER_DAY || 840) * 5;
      this.bondStageStartTick = world.tickCount;
      partner.bondStageStartTick = world.tickCount;
      this.bondStageSinceTick = world.tickCount;
      partner.bondStageSinceTick = world.tickCount;
      this.bondDevotion = 78;
      partner.bondDevotion = 78;
      this.bondStrain = 0;
      partner.bondStrain = 0;
      this.bondHoneymoonUntilTick = world.tickCount + hTicks;
      partner.bondHoneymoonUntilTick = world.tickCount + hTicks;
      this._affairTargetId = 0;
      this._affairProgress = 0;
      this._affairLastTick = 0;
      partner._affairTargetId = 0;
      partner._affairProgress = 0;
      partner._affairLastTick = 0;
      this.addJournal(world, `Married partner ${partner.name}`);
      partner.addJournal(world, `Married partner ${this.name}`);
    }

    this.syncHomeRoom(world);
    partner.syncHomeRoom(world);

    let chosenX = -1;
    let chosenY = -1;
    let chosenRoomId = 0;

    // v1.1.8: Cap household merges at ~2 Adults per enclosed room so multi-generation families don't cram 12 adults into 1 cottage!
    const canJoinRoom = (roomId, joiningNpc) => {
      if (!roomId || roomId <= 0) return false;
      const eid = world.getEstateIdForRoom ? world.getEstateIdForRoom(roomId) : 0;
      if (eid <= 0) return false;
      const cap = world.getEstateAdultCap ? world.getEstateAdultCap(eid) : 2;
      const curAdults = world.countEstateAdults ? world.countEstateAdults(eid, npcs) : 0;
      const joiningEst = (joiningNpc && joiningNpc.homeRoomId > 0 && world.getEstateIdForRoom)
        ? world.getEstateIdForRoom(joiningNpc.homeRoomId)
        : 0;
      const afterMerge = joiningEst === eid ? curAdults : (curAdults + 1);
      return afterMerge <= cap;
    };

    const eid1 = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    const eid2 = (partner.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(partner.homeRoomId) : 0;
    const infra1 = Boolean(eid1 > 0 && world.estateHasCultivatorInfra && world.estateHasCultivatorInfra(eid1));
    const infra2 = Boolean(eid2 > 0 && world.estateHasCultivatorInfra && world.estateHasCultivatorInfra(eid2));
    const cultAnchor1 = infra1 || (this.geniusRole === 'Cultivator' && eid1 > 0);
    const cultAnchor2 = infra2 || (partner.geniusRole === 'Cultivator' && eid2 > 0);

    const canUse1 = this.homeRoomId > 0 && (canJoinRoom(this.homeRoomId, partner) || (cultAnchor1 && !cultAnchor2));
    const canUse2 = partner.homeRoomId > 0 && (canJoinRoom(partner.homeRoomId, this) || (cultAnchor2 && !cultAnchor1));

    // v1.9.0a (?v=191): Commonfolk never branch out into private newlywed households!
    if (this.isCommonfolk && partner.isCommonfolk) {
      if (this.homeRoomId > 0) {
        chosenX = this.houseX;
        chosenY = this.houseY;
        chosenRoomId = this.homeRoomId;
      } else if (partner.homeRoomId > 0) {
        chosenX = partner.houseX;
        chosenY = partner.houseY;
        chosenRoomId = partner.homeRoomId;
      }
    } else if (this.isCommonfolk !== partner.isCommonfolk) {
      const mc = this.isCommonfolk ? partner : this;
      const cf = this.isCommonfolk ? this : partner;
      if (mc.homeRoomId > 0) {
        chosenX = mc.houseX;
        chosenY = mc.houseY;
        chosenRoomId = mc.homeRoomId;
        this.migrateCommonfolkPartnerToEstate(world, npcs, partner, log, true);
      } else {
        this.addJournal(world, `Spouse ${cf.name} awaiting a homestead`);
      }
    } else if (canUse1 && canUse2) {
      const cmp = (eid1 > 0 && eid2 > 0 && eid1 !== eid2 && world.compareEstatesForConsolidation)
        ? world.compareEstatesForConsolidation(eid1, eid2)
        : 0;
      if (cmp > 0) {
        chosenX = this.houseX;
        chosenY = this.houseY;
        chosenRoomId = this.homeRoomId;
      } else if (cmp < 0) {
        chosenX = partner.houseX;
        chosenY = partner.houseY;
        chosenRoomId = partner.homeRoomId;
      } else if (infra1 && !infra2 && this.homeRoomId > 0) {
        chosenX = this.houseX;
        chosenY = this.houseY;
        chosenRoomId = this.homeRoomId;
      } else if (infra2 && !infra1 && partner.homeRoomId > 0) {
        chosenX = partner.houseX;
        chosenY = partner.houseY;
        chosenRoomId = partner.homeRoomId;
      } else {
        const r1 = world.getRoomById(this.homeRoomId);
        const r2 = world.getRoomById(partner.homeRoomId);
        const est1 = eid1 > 0 && world.getEstateById ? world.getEstateById(eid1) : null;
        const est2 = eid2 > 0 && world.getEstateById ? world.getEstateById(eid2) : null;
        const score1 = (infra1 ? 1000 : 0) + (this.geniusRole === 'Cultivator' ? 500 : 0) +
          (est1 ? (est1.roomCount * 30 + est1.totalTiles * 1.5 + (est1.isStoneManor ? 40 : 0)) : (r1 ? r1.size : 0));
        const score2 = (infra2 ? 1000 : 0) + (partner.geniusRole === 'Cultivator' ? 500 : 0) +
          (est2 ? (est2.roomCount * 30 + est2.totalTiles * 1.5 + (est2.isStoneManor ? 40 : 0)) : (r2 ? r2.size : 0));
        if (score2 > score1) {
          chosenX = partner.houseX;
          chosenY = partner.houseY;
          chosenRoomId = partner.homeRoomId;
        } else {
          chosenX = this.houseX;
          chosenY = this.houseY;
          chosenRoomId = this.homeRoomId;
        }
      }
    } else if (infra1 && !infra2 && this.homeRoomId > 0) {
      chosenX = this.houseX;
      chosenY = this.houseY;
      chosenRoomId = this.homeRoomId;
    } else if (infra2 && !infra1 && partner.homeRoomId > 0) {
      chosenX = partner.houseX;
      chosenY = partner.houseY;
      chosenRoomId = partner.homeRoomId;
    } else if (canUse1) {
      chosenX = this.houseX;
      chosenY = this.houseY;
      chosenRoomId = this.homeRoomId;
    } else if (canUse2) {
      chosenX = partner.houseX;
      chosenY = partner.houseY;
      chosenRoomId = partner.homeRoomId;
    } else if ((this.homeRoomId > 0 || partner.homeRoomId > 0) && !cultAnchor1 && !cultAnchor2 && !this.isCommonfolk && !partner.isCommonfolk) {
      // Both parental estates are already at >= 2 * roomCount living Adults -> newlywed couple branches out to start their own household!
      this.homeRoomId = 0;
      this.houseX = -1;
      this.houseY = -1;
      this.bedX = -1;
      this.bedY = -1;
      partner.homeRoomId = 0;
      partner.houseX = -1;
      partner.houseY = -1;
      partner.bedX = -1;
      partner.bedY = -1;
      world._estateResCacheTick = -999;
    }

    // v1.4.2 Cross-Clan Co-habitation: cool any active estate feud, and retain natal Clan when natal Clan has >= 3 living adults!
    const chosenEstId = (chosenRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(chosenRoomId) : 0;
    const hostClanId = (chosenEstId > 0 && chosenEstId === eid2 && prevClan2 > 0)
      ? prevClan2
      : ((chosenEstId > 0 && chosenEstId === eid1 && prevClan1 > 0)
        ? prevClan1
        : (prevClan1 || prevClan2));
    if (prevClan1 > 0 && prevClan2 > 0 && prevClan1 !== prevClan2) {
      const incomingNpc = (hostClanId === prevClan1) ? partner : this;
      const incomingClanId = (hostClanId === prevClan1) ? prevClan2 : prevClan1;
      const incomingNatalAdults = world.countClanLivingAdults ? world.countClanLivingAdults(incomingClanId, npcs) : 0;
      const retainedNatalClan = incomingNatalAdults >= 3;
      if (this.turfFeuds) delete this.turfFeuds[partner.id];
      if (partner.turfFeuds) delete partner.turfFeuds[this.id];
      const cooled = (newlyBonded && eid1 > 0 && eid2 > 0 && eid1 !== eid2 && world.coolEstateFeudPair)
        ? world.coolEstateFeudPair(eid1, eid2, 'marriage_truce', this, npcs, log)
        : false;
      if (!retainedNatalClan && hostClanId > 0 && world.setNpcClan) {
        world.setNpcClan(incomingNpc, hostClanId);
      }
      if (newlyBonded && !cooled && Sim.Logger) {
        Sim.Logger.record('CLAN', `${this.name} & ${partner.name} bridged two Clans in marriage${retainedNatalClan ? ' (natal Clan retained)' : ''}`, {
          subtype: 'marriage_truce',
          clanA: prevClan1,
          clanB: prevClan2,
          adoptedClan: retainedNatalClan ? 0 : hostClanId,
          retainedNatalClan,
          day: world.day
        }, world);
      }
    } else if (hostClanId > 0 && world.setNpcClan) {
      if (this.clanId === 0) world.setNpcClan(this, hostClanId);
      if (partner.clanId === 0) world.setNpcClan(partner, hostClanId);
    }

    if (chosenRoomId > 0) {
      const room = world.getRoomById(chosenRoomId);
      const cx = room ? room.cx : chosenX;
      const cy = room ? room.cy : chosenY;
      this.houseX = chosenX;
      this.houseY = chosenY;
      this.homeRoomId = chosenRoomId;
      this.homeX = cx;
      this.homeY = cy;
      this.homeProject = null;
      if (eid1 > 0 && eid1 !== chosenEstId) {
        if ((infra1 || this.geniusRole === 'Cultivator') && world.reassignCultivatorPlots) {
          world.reassignCultivatorPlots(eid1, chosenEstId, this, 8);
        }
        this.savedHomeShells = null;
        this._savedEstateSig = '';
        this.bedX = -1;
        this.bedY = -1;
        this.syncHomeRoom(world);
        if (this.geniusRole === 'Alchemist' && world.clearStaleAlchemistStationRefs) {
          world.clearStaleAlchemistStationRefs(this.id, chosenEstId);
          if (this.setCd && Sim.CD && Sim.CD.PROP_RELOCATE !== undefined) this.setCd(Sim.CD.PROP_RELOCATE, 0);
        }
        if (world.releaseVacatedEstateIfEmpty) world.releaseVacatedEstateIfEmpty(eid1, npcs, log);
      }

      partner.houseX = chosenX;
      partner.houseY = chosenY;
      partner.homeRoomId = chosenRoomId;
      partner.homeX = cx;
      partner.homeY = cy;
      partner.homeProject = null;
      if (eid2 > 0 && eid2 !== chosenEstId) {
        if ((infra2 || partner.geniusRole === 'Cultivator') && world.reassignCultivatorPlots) {
          world.reassignCultivatorPlots(eid2, chosenEstId, partner, 8);
        }
        partner.savedHomeShells = null;
        partner._savedEstateSig = '';
        partner.bedX = -1;
        partner.bedY = -1;
        partner.syncHomeRoom(world);
        if (partner.geniusRole === 'Alchemist' && world.clearStaleAlchemistStationRefs) {
          world.clearStaleAlchemistStationRefs(partner.id, chosenEstId);
          if (partner.setCd && Sim.CD && Sim.CD.PROP_RELOCATE !== undefined) partner.setCd(Sim.CD.PROP_RELOCATE, 0);
        }
        if (world.releaseVacatedEstateIfEmpty) world.releaseVacatedEstateIfEmpty(eid2, npcs, log);
      }

      for (let i = 0; i < npcs.length; i++) {
        const k = npcs[i];
        if (k && !k.isOffMapOrOut(world) && k.getStage() === 'Child' && k.parentIds &&
            (k.parentIds[0] === this.id || k.parentIds[1] === this.id ||
             k.parentIds[0] === partner.id || k.parentIds[1] === partner.id)) {
          k.inLodging = false;
          k.lodgingEstateId = 0;
          k.lodgingFloor = '';
          k.houseX = chosenX;
          k.houseY = chosenY;
          k.homeRoomId = chosenRoomId;
          k.homeX = cx;
          k.homeY = cy;
          k.bedX = -1;
          k.bedY = -1;
          k.savedHomeShells = null;
          k._savedEstateSig = '';
          if (hostClanId > 0 && k.clanId === 0 && world.setNpcClan) world.setNpcClan(k, hostClanId);
        }
      }
      if (chosenEstId > 0 && world.getEstateById) {
        const chosenEst = world.getEstateById(chosenEstId);
        if (world.clearEstateVacancyState) {
          world.clearEstateVacancyState(chosenEstId);
        } else if (chosenEst) {
          chosenEst.isVacant = false;
          chosenEst.vacantSinceDay = 0;
          chosenEst.derelictForSalvage = false;
        }
        world._estateResCacheTick = -999;
      }
    } else {
      // Neither partner owns an enclosed room yet -> inherit an empty house or co-build one project (never for Commonfolk!)
      if (!this.isCommonfolk && !partner.isCommonfolk && !this.tryClaimEmptyHome(world, npcs, log)) {
        const sharedProj = this.homeProject || partner.homeProject;
        if (sharedProj) {
          this.homeProject = sharedProj;
          partner.homeProject = sharedProj;
        }
      }
    }
  },

  tryCourtship(world, npcs, log) {
    if (this.isOffMapOrOut(world) || !this.isMarriageEligible() || this.isExiled || this.isImprisoned) return false;
    if (world.tickCount < (this._romanceReboundUntil || 0)) return false;
    const isWrecker = this.hasTrait('homewrecker') && !this.hasTrait('loyal');
    const myPartner = this.getLivingPartner(npcs);
    if (myPartner && !isWrecker) return false;
    const babyBoom = Boolean(world.isHearthAndKinDecreeActive && world.isHearthAndKinDecreeActive());
    const minCourtH = isWrecker ? 23 : (babyBoom ? 44 : 58);
    const minCourtW = isWrecker ? 23 : (babyBoom ? 42 : 55);
    if (this.hunger <= minCourtH || this.warmth <= minCourtW) return false;

    let bestMatch = null;
    let bestDist = 999;
    let bestScore = -9999;

    // v1.1.6 / v2.9.6h: Hold locked courtship target across the 32-tick walk, but never pull a rain-sheltered villager back outdoors!
    const rainHoldCourt = Boolean((this.shouldStaySheltered && this.shouldStaySheltered(world)) || (world.weather === 'Rain' && world.tickCount < (this._rainShelterUntil || 0)));
    const myCourtEst = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
    const isSameRoomOrEstate = (other) => {
      const ot = world.inBounds(other.x, other.y) ? world.grid[other.y][other.x] : null;
      if (!ot || !ot.isIndoors) return false;
      if (this.homeRoomId > 0 && ot.roomId === this.homeRoomId) return true;
      return myCourtEst > 0 && world.getEstateIdForRoom && world.getEstateIdForRoom(ot.roomId) === myCourtEst;
    };
    if (this._courtTargetId > 0 && world.tickCount < (this._courtingUntil || 0)) {
      const locked = npcs[this._courtTargetId - 1];
      const lockedPartnerMismatch = ((this.bondStage === 1 || this.bondStage === 2) && this.bondPartnerId > 0 && (!locked || locked.id !== this.bondPartnerId)) ||
        (locked && (locked.bondStage === 1 || locked.bondStage === 2) && locked.bondPartnerId > 0 && locked.bondPartnerId !== this.id);
      if (!lockedPartnerMismatch && locked && !locked.isOffMapOrOut(world) && !locked.isImprisoned && locked.isMarriageEligible() && locked !== myPartner &&
          !locked.isExiled && !locked.isSleeping && locked.combatTargetId <= 0 && !locked.fleeTarget &&
          world.tickCount >= (locked._romanceReboundUntil || 0) &&
          (!rainHoldCourt || isSameRoomOrEstate(locked)) &&
          !this.isCloseKin(locked) && !this.isActionBlocked(world, `Courting / visiting ${locked.name}`) &&
          this.getTrust(locked.id) >= -0.10 && locked.getTrust(this.id) >= -0.10) {
        const lockedSpouse = locked.getLivingPartner(npcs);
        const lockedSpouseAway = !lockedSpouse || lockedSpouse.isOffMapOrOut(world) || lockedSpouse.isImprisoned ||
          (Math.abs(lockedSpouse.x - locked.x) + Math.abs(lockedSpouse.y - locked.y)) > 7;
        const spouseOk = !lockedSpouse || (isWrecker && !locked.hasTrait('loyal') && lockedSpouseAway);
        const ld = Math.abs(locked.x - this.x) + Math.abs(locked.y - this.y);
        if (spouseOk && ld <= 30) {
          bestMatch = locked;
          bestDist = ld;
        }
      }
      if (!bestMatch) this._courtTargetId = 0;
    }

    if (!bestMatch) {
      for (let i = 0; i < npcs.length; i++) {
        const other = npcs[i];
        if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned || !other.isMarriageEligible()) continue;
        if (other === myPartner) continue;
        // v2.2.2a: Block third-party courtship while Courting (1) or Betrothed (2)!
        if ((this.bondStage === 1 || this.bondStage === 2) && this.bondPartnerId > 0 && other.id !== this.bondPartnerId) continue;
        if ((other.bondStage === 1 || other.bondStage === 2) && other.bondPartnerId > 0 && other.bondPartnerId !== this.id) continue;
        if (other.isExiled || other.isSleeping || other.combatTargetId > 0 || other.fleeTarget) continue;
        if (rainHoldCourt && !isSameRoomOrEstate(other)) continue;
        if (world.tickCount < (other._romanceReboundUntil || 0)) continue;
        const otherSpouse = other.getLivingPartner(npcs);
        if (otherSpouse) {
          if (!isWrecker || other.hasTrait('loyal')) continue;
          // Homewrecker waits until target's spouse is out of sight (> 7 tiles away)!
          if (!otherSpouse.isOffMapOrOut(world) && !otherSpouse.isImprisoned &&
              (Math.abs(otherSpouse.x - other.x) + Math.abs(otherSpouse.y - other.y) <= 7)) continue;
        }
        if (this.isCloseKin(other)) continue;
        if (this.isActionBlocked(world, `Courting / visiting ${other.name}`)) continue;
        const tr = this.getTrust(other.id);
        const otr = other.getTrust(this.id);
        if (tr < -0.10 || otr < -0.10) continue;

        const d = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
        if (d > (babyBoom ? 36 : 28)) continue;

        const wreckerBonus = (isWrecker && otherSpouse) ? 9 : 0;
        const boomBonus = babyBoom ? 14 : 0;
        const sameOrUnalignedClan = (this.clanId || 0) === 0 || (other.clanId || 0) === 0 || this.clanId === other.clanId;
        const clanCourtMod = sameOrUnalignedClan ? 0.25 : -0.20;
        const chemMod = this.getPairChemistry ? (this.getPairChemistry(other) * 14) : 0;
        const continuityBonus = (this.bondPartnerId === other.id && (this.bondStage === 1 || this.bondStage === 2)) ? 25 : 0;
        const viabilityBonus = (!this.isCommonfolk && !other.isCommonfolk && this.isFemale !== other.isFemale && (this.homeRoomId > 0 || other.homeRoomId > 0)) ? 8 : 0;
        const score = (tr + otr + clanCourtMod) * 18 + chemMod + continuityBonus + viabilityBonus + wreckerBonus + boomBonus - d * 0.5;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = other;
          bestDist = d;
        }
      }
    }

    if (!bestMatch) {
      this._courtingUntil = 0;
      this._courtTargetId = 0;
      return false;
    }

    this._courtTargetId = bestMatch.id;
    if (bestDist > 2) {
      if (!this.moveToward(world, bestMatch.x, bestMatch.y)) {
        this._courtingUntil = 0;
        this._courtTargetId = 0;
        return false;
      }
      this._courtingUntil = Math.max(this._courtingUntil || 0, world.tickCount + 125);
      this.action = `Courting / visiting ${bestMatch.name}`;
      return true;
    }

    this._courtingUntil = 0;
    this._courtTargetId = 0;
    let swayMult = this.hasTrait('silver_tongued') ? 2.0 : 1.0;
    if ((world._activeGuestCount || 0) > 0 && Sim.SpecialAbilities) {
      const sivle = Sim.SpecialAbilities.getActiveGuest(world, 'sivle_peselry', npcs);
      if (sivle && Math.abs(sivle.x - this.x) + Math.abs(sivle.y - this.y) <= 8) swayMult *= 2.0;
    }
    this.action = `Courting ${bestMatch.name}`;
    this._didStationaryWork = true;
    this.adjustTrust(bestMatch.id, 0.16 * swayMult);
    bestMatch.adjustTrust(this.id, 0.16 * swayMult);
    if (this.adjustPsyche) this.adjustPsyche(3.0);
    if (bestMatch.adjustPsyche) bestMatch.adjustPsyche(2.5);

    const bestSpouse = bestMatch.getLivingPartner(npcs);
    if (isWrecker && (myPartner || bestSpouse)) {
      if (world.tickCount < (this._homewreckerCooldownUntil || 0)) {
        return false;
      }
      const dayTicks = Sim.CONFIG.TICKS_PER_DAY || 840;
      const targetInHoneymoon = Boolean(bestSpouse && world.tickCount < (bestMatch.bondHoneymoonUntilTick || 0));
      const selfInHoneymoon = Boolean(myPartner && world.tickCount < (this.bondHoneymoonUntilTick || 0));
      const targetCorruptRom = bestMatch.hasTrait('homewrecker') || bestMatch.hasTrait('deceitful');
      const targetDevoted = Boolean(bestSpouse && bestMatch.bondStage === 3 && (bestMatch.bondDevotion || 0) >= 55 && (bestMatch.bondStrain || 0) < 40);
      // v2.2.1a: 5-day honeymoon immunity & devotion/low-strain guard rebuff seducers with a 4-day cooldown!
      const isDevotedRebuff = Boolean(bestSpouse && (targetInHoneymoon || (targetDevoted && !targetCorruptRom)));
      if (isDevotedRebuff) {
        if (Sim.Meta) Sim.Meta.discover('milestone_devoted_rebuff', { world });
        bestMatch.adjustTrust(this.id, -0.55);
        this.adjustTrust(bestMatch.id, -0.25);
        bestMatch.bondDevotion = Math.min(100, (bestMatch.bondDevotion || 78) + 4);
        this._homewreckerCooldownUntil = world.tickCount + dayTicks * 4;
        bestMatch.say(
          targetInHoneymoon
            ? `We just swore our bond—leave us be, ${this.name}!`
            : `Keep your sweet talk to yourself, ${this.name}—my hearth is spoken for!`,
          'social',
          true,
          'Rebuffed a homewrecker!'
        );
        this.startConvoLink(bestMatch, 28, 'danger');
        if (log && Math.random() < 0.55) {
          log(`REBUFF! Devoted spouse ${bestMatch.name} sharply rejected ${this.name}'s advances.`, 'drama', { pos: [bestMatch.x, bestMatch.y], npcId: bestMatch.id });
        }
        this.moveCooldown = 4;
        return true;
      }
      if (selfInHoneymoon) {
        this._homewreckerCooldownUntil = world.tickCount + dayTicks * 4;
        return false;
      }
      if (this.getTrust(bestMatch.id) >= 0.48 && bestMatch.getTrust(this.id) >= 0.48) {
        // v2.2.1a: Multi-encounter temptation — require 3 spaced clandestine encounters across >= 2+ days!
        const cheater = bestSpouse ? bestMatch : this;
        const seducer = bestSpouse ? this : bestMatch;
        if (cheater._affairTargetId !== seducer.id) {
          cheater._affairTargetId = seducer.id;
          cheater._affairProgress = 0;
          cheater._affairLastTick = 0;
        }
        if (cheater._affairProgress === 0 || (world.tickCount - (cheater._affairLastTick || 0)) >= dayTicks) {
          cheater._affairProgress = Math.min(3, (cheater._affairProgress || 0) + 1);
          cheater._affairLastTick = world.tickCount;
        }
        if (cheater._affairProgress < 3) {
          this.say(`No one needs to know we met, ${bestMatch.name}...`, 'social', true, 'Shared a clandestine temptation.');
          this.startConvoLink(bestMatch, 34, 'social');
          this.moveCooldown = 4;
          return true;
        }
        let blowupFired = false;
        if (myPartner) {
          blowupFired = this.handleAffairDiscovery(world, npcs, this, bestMatch, myPartner, log, { allowRumor: true });
        }
        if (bestSpouse) {
          this.handleAffairDiscovery(world, npcs, bestMatch, this, bestSpouse, log, { allowRumor: !blowupFired });
        }
        // v2.2.1: Never auto-bond or marry an exposed cheater to their affair partner!
        this.say(`You don't need them, ${bestMatch.name}...`, 'danger', true, 'Triggered an affair breakup!');
        this.startConvoLink(bestMatch, 42, 'danger');
      } else if (this.convoCooldown <= 0) {
        this.say(`You deserve better company, ${bestMatch.name}...`, 'social', true, 'Flirted behind a spouse\'s back.');
        this.startConvoLink(bestMatch, 34, 'social');
      }
      this.moveCooldown = 4;
      return true;
    }

    if (!this.partnerId && !bestMatch.partnerId) {
      const prof = this.getPairCommitmentProfile(bestMatch);
      const minTrust = Math.min(this.getTrust(bestMatch.id), bestMatch.getTrust(this.id));
      const sinceA = this.bondStageSinceTick || this.bondStageStartTick || 0;
      const sinceB = bestMatch.bondStageSinceTick || bestMatch.bondStageStartTick || 0;
      const stageAge = world.tickCount - Math.max(sinceA, sinceB);
      if (this.bondStage === 0 && bestMatch.bondStage === 0 && (world.day || 1) >= 2 && minTrust >= prof.courtTrust) {
        this.bondStage = 1; bestMatch.bondStage = 1;
        this.bondPartnerId = bestMatch.id; bestMatch.bondPartnerId = this.id;
        this.bondStageStartTick = world.tickCount; bestMatch.bondStageStartTick = world.tickCount;
        this.bondStageSinceTick = world.tickCount; bestMatch.bondStageSinceTick = world.tickCount;
        this.bondDevotion = 25; bestMatch.bondDevotion = 25;
        this.bondStrain = 0; bestMatch.bondStrain = 0;
        this.say(`Would you walk with me by the hearth, ${bestMatch.name}?`, 'social', true, 'Began courting!');
        this.startConvoLink(bestMatch, 38, 'social');
      } else if (this.bondStage === 1 && this.bondPartnerId === bestMatch.id && bestMatch.bondStage === 1 &&
                 minTrust >= prof.betrothTrust && stageAge >= prof.minCourtTicks &&
                 this.hasPrivateResidentialRoom(world, bestMatch) &&
                 world.tickCount >= (world._nextBetrothalTick || 0)) {
        world._nextBetrothalTick = world.tickCount + (350 + (((this.id * 29 + bestMatch.id * 41) & 0xFF) % 151));
        this.bondStage = 2; bestMatch.bondStage = 2;
        this.bondStageStartTick = world.tickCount; bestMatch.bondStageStartTick = world.tickCount;
        this.bondStageSinceTick = world.tickCount; bestMatch.bondStageSinceTick = world.tickCount;
        this.bondDevotion = Math.max(45, this.bondDevotion || 45);
        bestMatch.bondDevotion = Math.max(45, bestMatch.bondDevotion || 45);
        this.migrateCommonfolkPartnerToEstate(world, npcs, bestMatch, log, false);
        this.say(`Let us get engaged, ${bestMatch.name}!`, 'eureka', true, 'Got engaged!');
        bestMatch.say(`Yes, ${this.name}! Together we'll build a home.`, 'social', true);
        this.startConvoLink(bestMatch, 42, 'social');
        if (log) log(`ENGAGED! ${this.name} & ${bestMatch.name} got engaged!`, 'life', { pos: [this.x, this.y], npcId: this.id });
      } else if (this.bondStage === 2 && this.bondPartnerId === bestMatch.id && bestMatch.bondStage === 2 &&
                 minTrust >= prof.swornTrust && stageAge >= prof.minBetrothTicks &&
                 this.hasHouseholdReadinessForBond(world, bestMatch) &&
                 world.tickCount >= (world._nextMarriageTick || 0)) {
        world._nextMarriageTick = world.tickCount + prof.ceremonySpacing;
        this.mergeHouseholds(world, npcs, bestMatch, log);
        this.say(`Let's share a roof together, ${bestMatch.name}!`, 'eureka', true, 'Married & moved in with partner!');
        bestMatch.say(`Gladly, ${this.name}!`, 'social', true, 'Married!');
        this.startConvoLink(bestMatch, 42, 'social');
        let mVigId = 0;
        if (Sim.DVR && Sim.DVR.recordVignette) {
          const mv = Sim.DVR.recordVignette(world, {
            category: 'marriage',
            headline: `${this.name} & ${bestMatch.name} Join Hearths`,
            x: this.x,
            y: this.y,
            actor: this,
            target: bestMatch
          });
          if (mv) mVigId = mv.id;
        }
        if (log) log(`MARRIED! ${this.name} & ${bestMatch.name} got married and moved in together!`, 'life', { pos: [this.x, this.y], npcId: this.id, vignetteId: mVigId });
      } else if (this.convoCooldown <= 0) {
        this.say(`I knew you were the one the second I laid eyes on you, ${bestMatch.name}.`, 'social', true, 'Courted a prospective partner.');
        bestMatch.say(`Hello my dear, ${this.name}.`, 'social', true, 'Enjoyed a courtship visit.');
        this.startConvoLink(bestMatch, 36, 'social');
      }
    } else if (this.convoCooldown <= 0) {
      this.say(`I knew you were the one the second I laid eyes on you, ${bestMatch.name}.`, 'social', true, 'Courted a prospective partner.');
      bestMatch.say(`Hello my dear, ${this.name}.`, 'social', true, 'Enjoyed a courtship visit.');
      this.startConvoLink(bestMatch, 36, 'social');
    }

    this.moveCooldown = 4;
    return true;
  },

  pickChildName(npcs, wantGender = '') {
    if (Sim.pickUniqueName) {
      return Sim.pickUniqueName(npcs, this._world, wantGender ? { gender: wantGender } : null);
    }
    const names = wantGender === 'F'
      ? (Sim.CONFIG.NAMES_FEMALE || Sim.CONFIG.NAMES)
      : (wantGender === 'M' ? (Sim.CONFIG.NAMES_MALE || Sim.CONFIG.NAMES) : Sim.CONFIG.NAMES);
    const start = Math.floor(Math.random() * names.length);
    for (let k = 0; k < names.length; k++) {
      const candidate = names[(start + k) % names.length];
      let taken = false;
      for (let i = 0; i < npcs.length; i++) {
        if (npcs[i].alive && npcs[i].name === candidate) {
          taken = true;
          break;
        }
      }
      if (!taken) return candidate;
    }
    return `${names[start]} II`;
  },

  tryPickMemorialAncestorName(world, npcs, partner) {
    if (!world || !npcs || Math.random() >= 0.12) return null;
    const minElder = Sim.CONFIG.ELDER_MIN_AGE || 70;
    const candidates = [];
    const seenIds = Object.create(null);

    const considerAncestor = (anc, weight) => {
      if (!anc || anc.alive || anc.wasCondemned || anc.isExiled || seenIds[anc.id]) return;
      if (this.getTrust(anc.id) < 0) return;
      if (anc.gen === 1 || anc.ageDays >= minElder || weight >= 2) {
        seenIds[anc.id] = true;
        candidates.push({ anc, weight });
      }
    };

    const pIds = [];
    if (this.parentIds) pIds.push(this.parentIds[0], this.parentIds[1]);
    if (partner && partner.parentIds) pIds.push(partner.parentIds[0], partner.parentIds[1]);
    for (let i = 0; i < pIds.length; i++) {
      const pid = pIds[i];
      if (pid > 0 && npcs[pid - 1]) {
        const pObj = npcs[pid - 1];
        considerAncestor(pObj, 3);
        if (pObj.parentIds) {
          for (let g = 0; g < pObj.parentIds.length; g++) {
            const gid = pObj.parentIds[g];
            if (gid > 0 && npcs[gid - 1]) considerAncestor(npcs[gid - 1], 2);
          }
        }
      }
    }
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o.alive) continue;
      if (o.gen === 1 || o.ageDays >= minElder) considerAncestor(o, 1);
    }
    if (candidates.length === 0) return null;

    candidates.sort((a, b) => b.weight - a.weight);
    const topPool = candidates.slice(0, Math.min(4, candidates.length));
    const chosen = topPool[Math.floor(Math.random() * topPool.length)].anc;
    const base = String(chosen.name || '').replace(/\s+(II|III|IV)$/i, '').trim();
    if (!base) return null;

    const isTakenLiving = (nm) => {
      for (let i = 0; i < npcs.length; i++) {
        if (npcs[i] && npcs[i].alive && npcs[i].name === nm) return true;
      }
      return false;
    };
    const recentlyDeadBase = world.recentDeathsByName && world.recentDeathsByName[base] !== undefined &&
      (world.day - world.recentDeathsByName[base]) <= 12;

    let finalName = base;
    if (isTakenLiving(base) || recentlyDeadBase || (chosen.gen === 1 && base.length <= 15 && Math.random() < 0.45)) {
      const suff2 = `${base.slice(0, 15)} II`;
      if (!isTakenLiving(suff2)) finalName = suff2;
      else {
        const suff3 = `${base.slice(0, 14)} III`;
        if (!isTakenLiving(suff3)) finalName = suff3;
        else return null;
      }
    }
    if (Sim.recordRecentName) Sim.recordRecentName(finalName);
    return { name: finalName, ancestorName: chosen.name };
  },

  isCloseKin(other) {
    if (!other) return false;
    if (this.parentIds && (this.parentIds[0] === other.id || this.parentIds[1] === other.id)) return true;
    if (other.parentIds && (other.parentIds[0] === this.id || other.parentIds[1] === this.id)) return true;
    if (this.childIds && this.childIds.length > 0) {
      for (let i = 0; i < this.childIds.length; i++) {
        if (this.childIds[i] === other.id) return true;
      }
    }
    if (other.childIds && other.childIds.length > 0) {
      for (let i = 0; i < other.childIds.length; i++) {
        if (other.childIds[i] === this.id) return true;
      }
    }
    if (this.parentIds && other.parentIds) {
      const a0 = this.parentIds[0];
      const a1 = this.parentIds[1];
      const b0 = other.parentIds[0];
      const b1 = other.parentIds[1];
      if ((a0 > 0 && (a0 === b0 || a0 === b1)) || (a1 > 0 && (a1 === b0 || a1 === b1))) {
        return true;
      }
    }
    return false;
  },

  handleAffairDiscovery(world, npcs, cheater, lover, spouse, log, opts = null) {
    if (!spouse || !spouse.alive || !cheater || cheater.isOffMapOrOut(world)) return false;
    const spouseOnMap = !spouse.isOffMapOrOut(world) && !spouse.isImprisoned;
    const spouseDist = spouseOnMap ? (Math.abs(spouse.x - cheater.x) + Math.abs(spouse.y - cheater.y)) : 999;
    const spousePresent = spouseOnMap && !spouse.isSleeping && spouseDist <= 13;
    let witnessed = spousePresent;
    if (!witnessed) {
      for (let i = 0; i < npcs.length; i++) {
        const w = npcs[i];
        if (!w || w.isOffMapOrOut(world) || w.isImprisoned || w === cheater || w === lover || w.getStage() === 'Child') continue;
        if (Math.abs(w.x - cheater.x) + Math.abs(w.y - cheater.y) <= 8 && w.getTrust(spouse.id) > 0.15) {
          witnessed = true;
          break;
        }
      }
    }
    const allowRumor = !(opts && opts.allowRumor === false);
    if (!spousePresent && !allowRumor) return false;
    if (!spousePresent && !witnessed && Math.random() >= 0.35) return false;

    // Betrayal discovered! Capture broken devotion before shattering bond & stamping rebound cooldowns.
    const brokenDevotion = spouse.bondDevotion || 0;
    spouse.adjustTrust(cheater.id, -0.95);
    spouse.adjustTrust(lover.id, -0.75);
    spouse.partnerId = 0;
    spouse.bondStage = 0;
    spouse.bondPartnerId = 0;
    spouse.bondDevotion = 0;
    spouse.bondStrain = 0;
    spouse.bondHoneymoonUntilTick = 0;
    spouse._affairTargetId = 0;
    spouse._affairProgress = 0;
    spouse._affairLastTick = 0;
    if (cheater.partnerId === spouse.id) cheater.partnerId = 0;
    if (cheater.bondPartnerId === spouse.id) {
      cheater.bondStage = 0;
      cheater.bondPartnerId = 0;
      cheater.bondDevotion = 0;
      cheater.bondStrain = 0;
      cheater.bondHoneymoonUntilTick = 0;
    }
    cheater._affairTargetId = 0;
    cheater._affairProgress = 0;
    cheater._affairLastTick = 0;

    const reboundTicks = (Sim.CONFIG.TICKS_PER_DAY || 840) * 3;
    cheater._romanceReboundUntil = Math.max(cheater._romanceReboundUntil || 0, world.tickCount + reboundTicks);
    spouse._romanceReboundUntil = Math.max(spouse._romanceReboundUntil || 0, world.tickCount + reboundTicks);

    let evictedCheater = false;
    let spouseLeftHome = false;
    if (spouse.homeRoomId > 0 && cheater.homeRoomId === spouse.homeRoomId) {
      const sharedEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(spouse.homeRoomId) : 0;
      const sharedEst = (sharedEstId > 0 && world.getEstateById) ? world.getEstateById(sharedEstId) : null;
      const ownerInfo = (sharedEstId > 0 && world.getEstateOwnerInfo) ? world.getEstateOwnerInfo(sharedEstId, npcs) : null;
      const cheaterOwnsEstate = Boolean(
        (sharedEst && sharedEst.founderId === cheater.id && sharedEst.founderId !== spouse.id) ||
        (ownerInfo && ownerInfo.ownerId === cheater.id && (!sharedEst || sharedEst.founderId !== spouse.id))
      );
      if (cheaterOwnsEstate) {
        spouse.homeRoomId = 0;
        spouse.houseX = -1;
        spouse.houseY = -1;
        spouse.homeProject = null;
        spouseLeftHome = true;
      } else {
        cheater.homeRoomId = 0;
        cheater.houseX = -1;
        cheater.houseY = -1;
        cheater.homeProject = null;
        evictedCheater = true;
      }
    }

    // Caught-cheating escalation: Crime of Passion vs. Jealous Brawl vs. Cold Eviction
    const isArmedLethal = (spouse.tool === 'iron_blade' || spouse.tool === 'iron_axe' || spouse.tool === 'stone_axe');
    const isCrimeOfPassion = Boolean(
      spousePresent && !spouse.hasTrait('pacifist') && isArmedLethal &&
      (spouse.hasTrait('bloodthirsty') || ((spouse.hasTrait('wrathful') || spouse.hasTrait('vengeful')) && brokenDevotion >= 75))
    );
    const isJealousBrawl = Boolean(
      !isCrimeOfPassion && spousePresent && !spouse.hasTrait('pacifist') && !spouse.hasTrait('stoic') &&
      (spouse.hasTrait('brawler') || spouse.hasTrait('wrathful') || spouse.hasTrait('vengeful') || brokenDevotion >= 60)
    );

    const chTile = (world.inBounds && world.inBounds(cheater.x, cheater.y) && world.grid && world.grid[cheater.y])
      ? world.grid[cheater.y][cheater.x]
      : null;
    const isCaughtIndoors = Boolean(spousePresent && chTile && chTile.isIndoors && !evictedCheater);
    let subMode = isCaughtIndoors ? 'caught_indoors' : 'doorstep_eviction';
    const bd = isCaughtIndoors
      ? ((Sim.Appearances && Sim.Appearances.resolveStageBackdrop) ? Sim.Appearances.resolveStageBackdrop(world, cheater.x, cheater.y) : 'wood_cabin')
      : 'homestead_yard';
    let vigTarget = cheater;
    let brawlRes = null;

    if (isCrimeOfPassion) {
      const pTarget = (lover && lover.alive && !lover.isOffMapOrOut(world) && (Math.abs(lover.x - spouse.x) + Math.abs(lover.y - spouse.y)) <= 8) ? lover : cheater;
      vigTarget = pTarget;
      subMode = 'crime_of_passion';
      const toolDef = Sim.CONFIG.TOOLS[spouse.tool] || Sim.CONFIG.TOOLS.stone_axe;
      const beforeHp = Math.round(pTarget.hp || 100);
      const dmg = Math.max(55, (toolDef.dmg || 25) * 3);
      pTarget.hp = Math.max(0, pTarget.hp - dmg);
      pTarget.lastDamageSource = 'combat';
      pTarget.hitFlash = 16;
      if (pTarget.hp <= 0 && spouse.handleCombatKill) {
        spouse.handleCombatKill(world, npcs, pTarget, toolDef, 'crime_of_passion', log);
      }
      brawlRes = {
        isMutual: false, resistedArrest: false, roundMask: 1, roundCount: 1,
        dmgLeft: 0, dmgRight: dmg, winnerSlot: 1,
        actorHpBefore: Math.round(spouse.hp || 100), actorHpAfter: Math.round(spouse.hp || 100),
        targetHpBefore: beforeHp, targetHpAfter: Math.round(pTarget.hp || 0)
      };
    } else if (isJealousBrawl) {
      const bTarget = (lover && lover.alive && !lover.isOffMapOrOut(world) && (Math.abs(lover.x - spouse.x) + Math.abs(lover.y - spouse.y)) <= 10)
        ? lover
        : ((Math.abs(cheater.x - spouse.x) + Math.abs(cheater.y - spouse.y)) <= 10 ? cheater : null);
      if (bTarget && spouse.resolveBrawl) {
        vigTarget = bTarget;
        subMode = 'jealous_brawl';
        brawlRes = spouse.resolveBrawl(world, npcs, bTarget, { lethal: false }, log);
        // Optional collateral crate/prop scuff during indoor/yard jealous brawl
        const T = Sim.CONFIG.TILES;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const cx = spouse.x + dx, cy = spouse.y + dy;
            if (world.inBounds(cx, cy) && world.grid[cy][cx] && world.grid[cy][cx].type === T.WOOD_CRATE) {
              world.grid[cy][cx].integrity = Math.max(10, (world.grid[cy][cx].integrity || 100) - 45);
              dx = 9; break;
            }
          }
        }
      }
    }

    let affVigId = 0;
    if (Sim.DVR && Sim.DVR.recordVignette) {
      const av = Sim.DVR.recordVignette(world, {
        category: 'affair_exposed',
        subtype: 'affair_exposed',
        subMode,
        badgeText: isCrimeOfPassion ? 'PASSION CRIME' : (subMode === 'jealous_brawl' ? 'JEALOUS BRAWL' : 'BETRAYAL'),
        targetProp: isCaughtIndoors || subMode === 'jealous_brawl' || isCrimeOfPassion ? 'none' : 'knapsack',
        stageBackdrop: bd,
        headline: isCrimeOfPassion
          ? `Crime of Passion! ${spouse.name} struck ${vigTarget.name}`
          : (subMode === 'jealous_brawl'
            ? `Jealous Brawl! ${spouse.name} fought ${vigTarget.name}`
            : (isCaughtIndoors
              ? `Betrayal! ${spouse.name} caught ${cheater.name} with ${lover.name}`
              : (spouseLeftHome
                ? `Betrayal! ${spouse.name} walked out on ${cheater.name}`
                : `Betrayal! ${spouse.name} evicted ${cheater.name}`))),
        x: spouseOnMap ? spouse.x : cheater.x,
        y: spouseOnMap ? spouse.y : cheater.y,
        actor: spouse,
        target: vigTarget,
        weaponUsed: isCrimeOfPassion ? (spouse.tool || 'stone_axe') : 'none',
        isMutual: brawlRes ? brawlRes.isMutual : false,
        roundMask: brawlRes ? brawlRes.roundMask : 0,
        roundCount: brawlRes ? brawlRes.roundCount : 0,
        dmgLeft: brawlRes ? brawlRes.dmgLeft : 0,
        dmgRight: brawlRes ? brawlRes.dmgRight : 0,
        winnerSlot: brawlRes ? brawlRes.winnerSlot : 0,
        actorHpBefore: brawlRes ? brawlRes.actorHpBefore : spouse.hp,
        actorHpAfter: brawlRes ? brawlRes.actorHpAfter : spouse.hp,
        hpBefore: brawlRes ? brawlRes.targetHpBefore : vigTarget.hp,
        hpAfter: brawlRes ? brawlRes.targetHpAfter : vigTarget.hp,
        verdict: isCrimeOfPassion ? 'CRIME OF PASSION' : (subMode === 'jealous_brawl' ? 'JEALOUS BRAWL' : 'BOND SHATTERED')
      });
      if (av) affVigId = av.id;
    }

    spouse.addJournal(world, spouseLeftHome ? `Betrayed by ${cheater.name} and left household` : `Betrayed by ${cheater.name}`);
    cheater.addJournal(world, evictedCheater ? `Caught betraying ${spouse.name} and evicted` : `Caught betraying ${spouse.name}`);
    spouse.say(
      isCrimeOfPassion
        ? `You shattered everything, ${vigTarget.name}!!`
        : (subMode === 'jealous_brawl'
          ? `You'll pay for ruining my hearth, ${vigTarget.name}!!`
          : (evictedCheater
            ? `You're a disgusting cheat, ${cheater.name}. Get out of this house!`
            : (spouseLeftHome
              ? `Keep your house, ${cheater.name}. We are finished!`
              : `You're a disgusting cheat, ${cheater.name}. We are finished!`))),
      'danger',
      true,
      isCrimeOfPassion ? 'Struck down lover in a crime of passion!' : (subMode === 'jealous_brawl' ? 'Started a jealous brawl!' : (evictedCheater ? 'Discovered an affair & evicted partner!' : 'Discovered an affair & broke the bond!'))
    );
    if (log) {
      const tailTxt = isCrimeOfPassion
        ? `unleashing a crime of passion against ${vigTarget.name}!`
        : (subMode === 'jealous_brawl'
          ? `erupting into a jealous brawl with ${vigTarget.name}!`
          : (evictedCheater
            ? 'shattering their bond and evicting them!'
            : (spouseLeftHome
              ? 'shattering their bond and storming out of the household!'
              : 'shattering their bond!')));
      log(
        `BETRAYAL! ${spouse.name} discovered ${cheater.name}'s affair with ${lover.name}—${tailTxt}`,
        'drama',
        { pos: spouseOnMap ? [spouse.x, spouse.y] : [cheater.x, cheater.y], npcId: spouse.id, vignetteId: affVigId }
      );
    }
    return true;
  },

  tryReproduce(world, npcs, log) {
    const T = Sim.CONFIG.TILES;
    if (this.isOffMapOrOut(world) || this.isImprisoned || !this.isMarriageEligible()) return false;
    // Strict Mutual Stage 3 Sworn Bond gate: NO unbonded best-friend, Courting, Betrothed, or affair conception!
    if (this.bondStage !== 3 || !this.partnerId || this.partnerId <= 0) return false;
    const babyBoom = Boolean(world.isHearthAndKinDecreeActive && world.isHearthAndKinDecreeActive());
    const minReproHp = babyBoom ? 50 : 60;
    const minReproH = babyBoom ? 40 : 50;
    const minReproW = babyBoom ? 38 : 48;
    if (this.reproCooldown > 0 || this.hp < minReproHp || this.hunger < minReproH || this.warmth < minReproW) return false;

    let aliveCount = 0;
    for (let i = 0; i < npcs.length; i++) {
      if (npcs[i].alive && !npcs[i].isOffMap && !npcs[i].inOutlands) aliveCount++;
    }
    if (aliveCount >= Sim.CONFIG.MAX_POP) return false;

    const mySpouse = this.getLivingPartner(npcs);
    if (!mySpouse || !mySpouse.alive ||
        mySpouse.bondStage !== 3 || mySpouse.partnerId !== this.id || this.partnerId !== mySpouse.id ||
        mySpouse.isOffMapOrOut(world) || mySpouse.isImprisoned || (mySpouse.isExiled && !this.isExiled) ||
        !mySpouse.isMarriageEligible() || mySpouse.reproCooldown > 0 ||
        mySpouse.hp < minReproHp || mySpouse.hunger < minReproH || mySpouse.warmth < minReproW ||
        this.isCloseKin(mySpouse)) {
      return false;
    }

    // Shared completed non-boarding-hall residential room gate
    if (this.homeRoomId <= 0 || mySpouse.homeRoomId <= 0) return false;
    const rmA = world.getRoomById ? world.getRoomById(this.homeRoomId) : null;
    const rmB = world.getRoomById ? world.getRoomById(mySpouse.homeRoomId) : null;
    const isPrivateResRoom = (rm) => Boolean(rm && !rm.isBoardingHallRoom && !(world.isCustodyRoom ? world.isCustodyRoom(rm) : rm.isGaolRoom) && !rm.isTavernRoom && !rm.isMootRoom);
    if (!isPrivateResRoom(rmA) || !isPrivateResRoom(rmB)) return false;
    const samePrivateHome = (this.homeRoomId === mySpouse.homeRoomId) ||
      Boolean(world.areRoomsInSameEstate && world.areRoomsInSameEstate(this.homeRoomId, mySpouse.homeRoomId));
    if (!samePrivateHome) return false;

    if (!world.inBounds(this.x, this.y) || !world.inBounds(this.houseX, this.houseY)) return false;
    const curTile = world.grid[this.y][this.x];
    if (curTile && curTile.isIndoors && curTile.roomId > 0 && world.rooms &&
        world.rooms[curTile.roomId - 1] && world.rooms[curTile.roomId - 1].isBoardingHallRoom) {
      return false;
    }
    const camp = (curTile && curTile.isIndoors) ? { x: this.x, y: this.y } : { x: this.houseX, y: this.houseY };

    const spouseDist = Math.abs(mySpouse.x - this.x) + Math.abs(mySpouse.y - this.y);
    if (spouseDist > 34) return false;
    const partner = mySpouse;
    const bestDist = spouseDist;
    const isAffair = false;

    // Surplus gate across ALL food types (berries, rations, smoked meat, smoked fish, grain)
    let storedFood = this.countCampFoodAndDeduct(world, camp.x, camp.y, 0);
    if (storedFood < 12 && (this.homeX !== camp.x || this.homeY !== camp.y)) {
      storedFood = Math.max(storedFood, this.countCampFoodAndDeduct(world, this.homeX, this.homeY, 0));
    }
    const ws = world.stats || {};
    const villageFood = (ws.storedBerries || 0) + (ws.storedRations || 0) + (ws.storedSmokedMeat || 0) + (ws.storedSmokedFish || 0) + (ws.storedGrain || 0);
    const effectiveReserves = Math.max(storedFood, villageFood);
    const effectivePerPerson = Math.max(this.situation ? (this.situation.campFoodPerPerson || 0) : 0, villageFood / Math.max(1, aliveCount));
    const minReserves = Math.max(4, ((world.season === 'Autumn' || world.season === 'Winter') ? 8 : 6) - (babyBoom ? 2 : 0));
    const minPerPerson = Math.max(0.6, ((world.season === 'Autumn' || world.season === 'Winter') ? 1.6 : 1.1) - (babyBoom ? 0.35 : 0));
    if (effectiveReserves < minReserves || effectivePerPerson < minPerPerson) return false;

    // Walk home or to partner if not yet together (2 -> 6 tile hysteresis on 'repro_home' eliminates "Joining partner" <-> "Heading indoors" chatter!)
    const alreadyHeadingIndoors = (this._errandDomain === 'partner_hearth' && this._errandStruct === 'repro_home') ||
      world.tickCount < (this._partnerIndoorUntil || 0);
    const maxPartnerGapForHome = alreadyHeadingIndoors ? 8 : 2;
    if (this.homeRoomId > 0 && world.inBounds(this.houseX, this.houseY) && !curTile.isIndoors &&
        Math.abs(this.houseX - this.x) + Math.abs(this.houseY - this.y) <= 12 && bestDist <= maxPartnerGapForHome) {
      const homeDest = this.findHomeTile(world, 'shelter') || { x: this.houseX, y: this.houseY };
      if (this.moveToward(world, homeDest.x, homeDest.y)) {
        this._reproWalkUntil = Math.max(this._reproWalkUntil || 0, world.tickCount + 135);
        this.commitWorkErrand(world, 'partner_hearth', 135, 'repro_home', homeDest.x, homeDest.y);
        // v1.2.2: >= 90-tick sticky doorway commitment so couples finish walking indoors together
        if (world.tickCount >= (this._partnerIndoorUntil || 0)) this._partnerIndoorUntil = world.tickCount + 95;
        this.action = 'Heading indoors with partner';
        return true;
      }
    }
    if (this.homeRoomId > 0 && curTile.isIndoors && alreadyHeadingIndoors &&
        bestDist > 2 && bestDist <= maxPartnerGapForHome &&
        world.areRoomsInSameEstate(curTile.roomId, this.homeRoomId)) {
      const homeDest = this.findHomeTile(world, 'shelter') || { x: this.x, y: this.y };
      if ((this.x !== homeDest.x || this.y !== homeDest.y) && this.moveToward(world, homeDest.x, homeDest.y)) {
        this.action = 'Heading indoors with partner';
        return true;
      }
      this.action = 'Heading indoors with partner';
      this._didStationaryWork = true;
      this.moveCooldown = 2;
      return true;
    }
    if (bestDist > 2) {
      if (!this.moveToward(world, partner.x, partner.y)) {
        this._reproWalkUntil = 0;
        this.clearWorkErrand('partner_hearth');
        return false;
      }
      this._reproWalkUntil = Math.max(this._reproWalkUntil || 0, world.tickCount + 135);
      this.commitWorkErrand(world, 'partner_hearth', 135, 'repro_join', partner.x, partner.y);
      this.action = `Joining partner ${partner.name}`;
      return true;
    }
    this._reproWalkUntil = 0;
    this.clearWorkErrand('partner_hearth');

    // Find safe walkable tile adjacent to parent for the newborn
    let spawnX = this.x;
    let spawnY = this.y;
    for (let i = 0; i < 8; i++) {
      const nx = this.x + DIRS_8[i][0];
      const ny = this.y + DIRS_8[i][1];
      if (!world.inBounds(nx, ny)) continue;
      const t = world.grid[ny][nx];
      if (t.type.walkable && !t.onFire && t.type !== T.CAMPFIRE && t.temp < 95) {
        spawnX = nx;
        spawnY = ny;
        break;
      }
    }

    // Consume up to 3 stored food reserves to support the new child
    const deducted = Math.min(3, this.countCampFoodAndDeduct(world, camp.x, camp.y, 3));
    if (deducted < 3 && (this.homeX !== camp.x || this.homeY !== camp.y)) {
      this.countCampFoodAndDeduct(world, this.homeX, this.homeY, 3 - deducted);
    }

    // Mendelian single-parent gene selection + mutation (prevents multi-century DNA flattening!)
    const childDna = Sim.inheritMendelianDna
      ? Sim.inheritMendelianDna(this.dna, partner.dna)
      : {
          sociability: Math.max(0.02, Math.min(0.98, (Math.random() < 0.5 ? this.dna.sociability : partner.dna.sociability) + (Math.random() * 0.24 - 0.12))),
          caution: Math.max(0.02, Math.min(0.98, (Math.random() < 0.5 ? this.dna.caution : partner.dna.caution) + (Math.random() * 0.24 - 0.12))),
          industriousness: Math.max(0.02, Math.min(0.98, (Math.random() < 0.5 ? this.dna.industriousness : partner.dna.industriousness) + (Math.random() * 0.24 - 0.12))),
          empathy: Math.max(0.02, Math.min(0.98, (Math.random() < 0.5 ? this.dna.empathy : partner.dna.empathy) + (Math.random() * 0.24 - 0.12))),
          aggression: Math.max(0.02, Math.min(0.98, (Math.random() < 0.5 ? this.dna.aggression : partner.dna.aggression) + (Math.random() * 0.24 - 0.12)))
        };
    const childTraits = Sim.rollInitialTraits ? Sim.rollInitialTraits(childDna, this, partner) : [];
    const childMemory = {
      fireFear: ((this.memory.fireFear + partner.memory.fireFear) * 0.5) * 0.38,
      coldFear: ((this.memory.coldFear + partner.memory.coldFear) * 0.5) * 0.38,
      rotAwareness: ((this.memory.rotAwareness + partner.memory.rotAwareness) * 0.5) * 0.38,
      spoilAwareness: ((this.memory.spoilAwareness + partner.memory.spoilAwareness) * 0.5) * 0.38
    };

    const sharedHouseX = this.houseX;
    const sharedHouseY = this.houseY;

    const childGen = Math.max(this.gen, partner.gen) + 1;
    const ancestorHonor = this.tryPickMemorialAncestorName(world, npcs, partner);
    const wantChildG = Math.random() < 0.5 ? 'F' : 'M';
    const childName = ancestorHonor ? ancestorHonor.name : this.pickChildName(npcs, wantChildG);
    const childIsFemale = Sim.Appearances
      ? (Sim.Appearances.getGenderForName ? Sim.Appearances.getGenderForName(childName) === 'F' : Sim.Appearances.isFemaleName(childName))
      : (wantChildG === 'F');
    const childLookBits = Sim.Appearances ? Sim.Appearances.inheritLookBits(this, partner, childIsFemale) : 0;
    const myDyn = world.getNpcDynastyInfo ? world.getNpcDynastyInfo(this, npcs) : null;
    const pDyn = (!myDyn && world.getNpcDynastyInfo) ? world.getNpcDynastyInfo(partner, npcs) : null;
    const useDyn = myDyn || pDyn;
    const child = new Sim.NPC(npcs.length + 1, childName, spawnX, spawnY, {
      gen: childGen,
      ageDays: 0,
      birthDay: world.day,
      dna: childDna,
      traits: childTraits,
      memory: childMemory,
      isFemale: childIsFemale ? 1 : 0,
      lookBits: childLookBits,
      parents: [this.name, partner.name],
      parentIds: [this.id, partner.id],
      homeX: camp.x,
      homeY: camp.y,
      houseX: sharedHouseX,
      houseY: sharedHouseY,
      dynastyFounderId: useDyn ? useDyn.founderId : 0,
      dynastyHouseName: useDyn ? useDyn.houseName : '',
      clanId: this.clanId || partner.clanId || 0,
      faction: this.faction || partner.faction || null
    });
    if (ancestorHonor) {
      child.namedAfterAncestor = ancestorHonor.ancestorName;
      child.addJournal(world, `Named in memory of respected ancestor ${ancestorHonor.ancestorName}`);
    }
    child._world = world;
    child._npcs = npcs;
    child.syncHomeRoom(world);
    child.inventory.berries = 1;

    const partnerSpouse = partner.getLivingPartner(npcs);
    if (!isAffair && this.partnerId === partner.id && this.bondStage === 3 && partnerSpouse === this) {
      this.mergeHouseholds(world, npcs, partner, log, { syncOnly: true });
      child.houseX = this.houseX;
      child.houseY = this.houseY;
      child.syncHomeRoom(world);
      if (this.clanId > 0 && world.setNpcClan) world.setNpcClan(child, this.clanId);
    }
    this.childIds.push(child.id);
    partner.childIds.push(child.id);
    this.addJournal(world, `Welcomed child ${childName} with ${partner.name}`);
    partner.addJournal(world, `Welcomed child ${childName} with ${this.name}`);
    this.prideTimer = 260;
    partner.prideTimer = 260;
    this.startConvoLink(partner, 40, 'social');

    if (isAffair) {
      let blowupFired = false;
      if (mySpouse && mySpouse !== partner) {
        blowupFired = this.handleAffairDiscovery(world, npcs, this, partner, mySpouse, log, { allowRumor: true });
      }
      if (partnerSpouse && partnerSpouse !== this) {
        this.handleAffairDiscovery(world, npcs, partner, this, partnerSpouse, log, { allowRumor: !blowupFired });
      }
    }

    // Kinship trust bonds
    this.adjustTrust(partner.id, 0.25);
    partner.adjustTrust(this.id, 0.25);
    this.adjustTrust(child.id, 0.75);
    child.adjustTrust(this.id, 0.75);
    partner.adjustTrust(child.id, 0.75);
    child.adjustTrust(partner.id, 0.75);

    npcs.push(child);

    // 5-day birth cooldown (shortened to 3 days under "Hearth & Kin" Baby Boom Decree)
    const cooldownTicks = (babyBoom ? 3 : 5) * 24 * Sim.CONFIG.TICKS_PER_HOUR;
    this.reproCooldown = cooldownTicks;
    partner.reproCooldown = cooldownTicks;
    this.childrenCount++;
    partner.childrenCount++;
    this.hunger = Math.max(40, this.hunger - 12);
    partner.hunger = Math.max(40, partner.hunger - 10);

    this.action = `Welcomed baby ${childName}!`;
    partner.action = `Welcomed baby ${childName}!`;
    this.say(`Welcome to the tribe, little ${childName}!`, 'social', true, 'Welcome to the tribe, little one!');
    child.say('Hello world!', 'eureka', true);
    log(`${this.name} & ${partner.name} welcomed a child, ${childName} (Gen ${childGen}), fueled by thriving camp stores!`, 'life', { pos: [child.x, child.y], npcId: child.id });
    this.moveCooldown = 6;
    return true;
  },

  // v1.3.0: Multi-ration charity batch + immediate consumption on arrival + 240-tick recipient cooldown
  transferCharityFoodBatch(world, recipient, maxItems = 3, isFamily = false) {
    if (!recipient) return null;
    const totalFood = Sim.NPCHelpers.countEdibleFood(this.inventory);
    if (totalFood <= 0) return null;
    const keepMin = this.hunger > 72 ? 0 : 1;
    const canGiveTotal = Math.min(maxItems, Math.max(0, totalFood - keepMin));
    if (canGiveTotal <= 0) return null;

    let given = 0;
    let firstLabel = 'berries';
    const order = [
      { key: 'smokedMeat', gain: 38, label: 'smoked meat' },
      { key: 'grain', gain: 32, label: 'cured grain' },
      { key: 'rations', gain: 30, label: 'dried rations' },
      { key: 'berries', gain: 25, label: 'berries' }
    ];
    for (let k = 0; k < order.length && given < canGiveTotal; k++) {
      const spec = order[k];
      while ((this.inventory[spec.key] || 0) > 0 && given < canGiveTotal) {
        this.inventory[spec.key]--;
        if (given === 0) firstLabel = spec.label;
        given++;
        if (recipient.hunger < 78) {
          recipient.hunger = Math.min(100, recipient.hunger + spec.gain);
        } else if (recipient.freeCarrySpace() > 0) {
          recipient.inventory[spec.key] = (recipient.inventory[spec.key] || 0) + 1;
        } else {
          recipient.hunger = Math.min(100, recipient.hunger + Math.round(spec.gain * 0.6));
        }
      }
    }
    if (given <= 0) return null;

    recipient._charityCooldownUntil = world.tickCount + (Sim.CONFIG.CHARITY_COOLDOWN_TICKS || 240);
    if (recipient.adjustPsyche) recipient.adjustPsyche(isFamily ? 8 : 5);
    if (this.adjustPsyche) this.adjustPsyche(3);
    return { count: given, label: firstLabel };
  },

  tryGiftFood(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return false;
    if (this.isBornCorruptGenius && this.isBornCorruptGenius()) return false;
    let needy = null;
    if (this._foodDeliveryTargetId > 0) {
      const locked = npcs[this._foodDeliveryTargetId - 1];
      if (locked && locked !== this && locked.alive && !locked.isOffMapOrOut(world) && !locked.isImprisoned &&
          world.tickCount >= (locked._charityCooldownUntil || 0) && locked.hunger < 42 &&
          (Math.abs(locked.x - this.x) + Math.abs(locked.y - this.y)) <= 32) {
        needy = locked;
      } else {
        this._foodDeliveryTargetId = 0;
      }
    }
    let bestScore = -999;
    if (!needy) {
    for (let i = 0; i < npcs.length; i++) {
      const other = npcs[i];
      if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned) continue;
      if (world.tickCount < (other._charityCooldownUntil || 0)) continue;
      if (other.hunger >= 36) continue;
      const tr = this.getTrust(other.id);
      if (tr < -0.20) continue;
      const d = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
      if (d > 22) continue;
      const isKinOrFriend = this.isCloseKin(other) || this.partnerId === other.id || tr >= 0.25;
      const roadLinked = d > 8 && isKinOrFriend && world.areConnectedByTradeRoad &&
                         world.areConnectedByTradeRoad(this.x, this.y, other.x, other.y);
      if (d > 8 && !roadLinked) continue;
      const roadBonus = (roadLinked || (isKinOrFriend && world.areConnectedByTradeRoad && world.areConnectedByTradeRoad(this.x, this.y, other.x, other.y))) ? 14 : 0;
      const score = (36 - other.hunger) + tr * 18 + roadBonus - d * (roadBonus > 0 ? 0.8 : 1.5);
      if (score > bestScore) {
        bestScore = score;
        needy = other;
      }
    }
    }
    if (!needy) return false;
    if (this.shouldStaySheltered && this.shouldStaySheltered(world) && needy.hunger >= 20) return false;

    const d = Math.abs(needy.x - this.x) + Math.abs(needy.y - this.y);
    if (d <= 1) {
      const batch = this.transferCharityFoodBatch(world, needy, 3, false);
      if (!batch) {
        this._foodDeliveryTargetId = 0;
        return false;
      }

      needy.adjustTrust(this.id, 0.35);
      this.adjustTrust(needy.id, 0.20);
      if (this.adjustFun) this.adjustFun(4);
      if (needy.adjustFun) needy.adjustFun(4);
      world.stats.giftsShared++;
      this.action = `Shared food with ${needy.name}`;
      this._foodDeliveryTargetId = 0;
      if (this.clearTaskCommit) this.clearTaskCommit('food_delivery');
      this.say(`Here ${needy.name}, eat these ${batch.label}!`, 'social', true, 'Here, eat this!');
      needy.say('Thank you—saved my life!', 'social', true);
      log(`${this.name} gifted ${batch.count} ${batch.label} to starving ${needy.name}.`, 'life', { pos: [this.x, this.y], npcId: this.id });
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }

    if (!this.moveToward(world, needy.x, needy.y)) {
      this._foodDeliveryTargetId = 0;
      if (this.clearTaskCommit) this.clearTaskCommit('food_delivery');
      return false;
    }
    this._foodDeliveryTargetId = needy.id;
    if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'food_delivery', 90);
    this.action = `Bringing food to ${needy.name}`;
    return true;
  },

  tryCaregiveFamily(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return false;
    const T = Sim.CONFIG.TILES;
    const myFood = Sim.NPCHelpers.countEdibleFood(this.inventory);
    const canSpareInHand = myFood >= 2 || (myFood === 1 && this.hunger >= 68);

    let target = null;
    let needType = '';
    let bestScore = -999;

    if (this._foodDeliveryTargetId > 0) {
      const locked = npcs[this._foodDeliveryTargetId - 1];
      const lockedFood = locked ? Sim.NPCHelpers.countEdibleFood(locked.inventory) : 1;
      if (locked && locked !== this && locked.alive && !locked.isOffMapOrOut(world) && !locked.isImprisoned &&
          world.tickCount >= (locked._charityCooldownUntil || 0) && locked.hunger < 55 && lockedFood === 0 &&
          (Math.abs(locked.x - this.x) + Math.abs(locked.y - this.y)) <= 40) {
        target = locked;
        needType = 'food';
      } else {
        this._foodDeliveryTargetId = 0;
        if (this.clearTaskCommit) this.clearTaskCommit('food_delivery');
      }
    }

    if (!target) {
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned) continue;
      const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
      if (d > 28) continue;

      const isPartner = this.partnerId === o.id;
      const isChild = o.parentIds && (o.parentIds[0] === this.id || o.parentIds[1] === this.id);
      const isParent = this.parentIds && (this.parentIds[0] === o.id || this.parentIds[1] === o.id);
      const tr = this.getTrust(o.id);
      if (!isPartner && !isChild && !isParent && tr <= 0.45) continue;
      const roadLinked = world.areConnectedByTradeRoad && world.areConnectedByTradeRoad(this.x, this.y, o.x, o.y);
      if (d > 16 && !roadLinked) continue;

      const kinWeight = ((isPartner && this.bondStage === 3) ? 55 : ((isChild || isPartner || isParent) ? 20 : (o.getStage() === 'Elder' ? 14 : 6))) + (roadLinked ? 12 : 0);
      const otherFood = Sim.NPCHelpers.countEdibleFood(o.inventory);

      if (world.tickCount >= (o._charityCooldownUntil || 0) && o.hunger < 45 && otherFood === 0) {
        const score = (45 - o.hunger) + kinWeight - d;
        if (score > bestScore) {
          bestScore = score;
          target = o;
          needType = 'food';
        }
      } else if ((o.warmth < 50 || o.hp < 75) && o.homeRoomId > 0 && this.inventory.wood >= 1) {
        const score = (55 - o.warmth) * 0.5 + kinWeight - d;
        if (score > bestScore) {
          bestScore = score;
          target = o;
          needType = 'hearth';
        }
      }
    }
    }

    if (!target) return false;

    if (needType === 'food') {
      if (this.shouldStaySheltered && this.shouldStaySheltered(world) && target.hunger >= 20) return false;
      if (!canSpareInHand) {
        if (this.freeCarrySpace() > 0 && this.situation.campFoodPerPerson >= 0.8) {
          if (this.withdrawFoodFromStorage(world)) {
            this.action = `Fetching rations for ${target.name}`;
            return true;
          }
        }
        this._foodDeliveryTargetId = 0;
        if (this.clearTaskCommit) this.clearTaskCommit('food_delivery');
        return false;
      }

      const d = Math.abs(target.x - this.x) + Math.abs(target.y - this.y);
      if (d <= 1) {
        const batch = this.transferCharityFoodBatch(world, target, 3, true);
        if (!batch) {
          this._foodDeliveryTargetId = 0;
          return false;
        }

        target.adjustTrust(this.id, 0.30);
        this.adjustTrust(target.id, 0.20);
        world.stats.giftsShared++;
        this.action = `Brought ${batch.label} to ${target.name}`;
        this._foodDeliveryTargetId = 0;
        if (this.clearTaskCommit) this.clearTaskCommit('food_delivery');
        this.say(`Brought you ${batch.count} ${batch.label}, ${target.name}!`, 'social', true, 'Brought food to a loved one!');
        target.say(`Thank you, ${this.name}!`, 'social', true, 'Thanked a caregiver!');
        this.startConvoLink(target, 38, 'social');
        if (target.getStage() === 'Elder' || target.getStage() === 'Child' || target.hunger < 26) {
          this.addJournal(world, `Cared for hungry ${target.name}`);
        }
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }

      if (!this.moveToward(world, target.x, target.y)) {
        this._foodDeliveryTargetId = 0;
        if (this.clearTaskCommit) this.clearTaskCommit('food_delivery');
        return false;
      }
      this._foodDeliveryTargetId = target.id;
      if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'food_delivery', 90);
      this.action = `Bringing food to ${target.name}`;
      return true;
    }

    if (needType === 'hearth') {
      const targetHearth = this.findNearestReachableTile(world, T.HEARTH, 16, (t) => t.roomId === target.homeRoomId && t.fuel < 95);
      if (!targetHearth) return false;
      const d = Math.abs(targetHearth.x - this.x) + Math.abs(targetHearth.y - this.y);
      if (d <= 1) {
        const ht = world.grid[targetHearth.y][targetHearth.x];
        ht.fuel += 140;
        ht.temp = 240;
        this.inventory.wood--;
        target.adjustTrust(this.id, 0.20);
        this.adjustTrust(target.id, 0.12);
        this.action = `Stoked ${target.name}'s hearth`;
        this._didStationaryWork = true;
        this.say(`Stoked the hearth to keep you warm, ${target.name}.`, 'social', true, 'Stoked the hearth for family.');
        if (Math.abs(target.x - this.x) + Math.abs(target.y - this.y) <= 4) {
          target.say('Much warmer now—thank you!', 'social', true);
          this.startConvoLink(target, 36, 'social');
        }
        this.moveCooldown = 4;
        return true;
      }
      if (!this.moveAdjacentTo(world, targetHearth.x, targetHearth.y)) return false;
      this.action = `Going to stoke ${target.name}'s hearth`;
      return true;
    }

    return false;
  },

  stepGriefAndMemorial(world, npcs, log) {
    const T = Sim.CONFIG.TILES;
    const pm = this.pendingMemorial;
    if (!pm) return false;

    if (world && world.canBystanderBuryCorpse && !world.canBystanderBuryCorpse(this, pm.name, npcs)) {
      const cs = world.getCorpseRecordByName ? world.getCorpseRecordByName(pm.name) : null;
      if (cs && (cs.custodyStage === 'in_transit' || cs.custodyStage === 'autopsying' || cs.custodyStage === 'buried')) {
        this.pendingMemorial = null;
      }
      return false;
    }

    // v1.3.3: Never place wayside cairns when a consecrated Civic Cemetery has open grave capacity!
    if (world && world.cemetery && world.findOpenCemeterySlot && world.findOpenCemeterySlot() &&
        !pm.isPariah && !pm.wasCondemned && !pm.isExiled) {
      return false;
    }

    pm.ticks++;
    if (pm.ticks > 520 || (world.honoredNames && world.honoredNames[pm.name])) {
      this.pendingMemorial = null;
      return false;
    }

    if (this.inventory.stone < 1) {
      if (this.freeCarrySpace() < 1 && this.inventory.berries > 1) this.inventory.berries--;
      if (this.trySalvageRuin(world, npcs, 'stone', log)) return true;
      const found = this.seekAndHarvest(world, T.STONE_NODE, `Gathering stone for ${pm.name}'s cairn`, log, false, 24);
      if (!found && pm.ticks > 80) {
        this.pendingMemorial = null;
      }
      return found;
    }

    // Find a peaceful outdoor spot near where they lived or fell (avoiding doors, rooms, bridges)
    let spot = null;
    let bestD = 999;
    for (let r = 1; r <= 5 && !spot; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const mx = pm.x + dx;
          const my = pm.y + dy;
          if (!world.inBounds(mx, my)) continue;
          if (mx === this.x && my === this.y) continue;
          const mt = world.grid[my][mx];
          if (mt.isIndoors || mt.onFire) continue;
          if (mt.type !== T.GRASS && mt.type !== T.DIRT && mt.type !== T.ASH) continue;
          if (this.blocksAnyDoorway(world, mx, my)) continue;
          if (this.isTargetBlacklisted(world, mx, my)) continue;
          if (this.isTileInAnyHomeProject(npcs, mx, my)) continue;
          const d = Math.abs(mx - this.x) + Math.abs(my - this.y);
          if (d < bestD) {
            bestD = d;
            spot = { x: mx, y: my };
          }
        }
      }
    }

    if (!spot) {
      this.pendingMemorial = null;
      return false;
    }

    const d = Math.abs(spot.x - this.x) + Math.abs(spot.y - this.y);
    if (d <= 1) {
      world.setTile(spot.x, spot.y, T.MEMORIAL, null, this);
      const cairn = world.grid[spot.y][spot.x];
      cairn.memorialFor = pm.name;
      cairn.memorial = {
        name: pm.name,
        ageDays: pm.ageDays,
        gen: pm.gen,
        day: world.day,
        cause: pm.cause,
        erectedBy: this.name
      };
      if (world.honoredNames) world.honoredNames[pm.name] = true;
      if (world.markCorpseRemovedByName) world.markCorpseRemovedByName(pm.name);
      this.inventory.stone--;
      this.pendingMemorial = null;
      this.action = `Raised cairn for ${pm.name}`;
      this.say(`Rest in peace, ${pm.name}.`, 'social', true, 'Raised a memorial cairn.');
      this.addJournal(world, `Raised a memorial cairn for ${pm.name}`);
      if (typeof log === 'function') {
        log(`${this.name} raised a stone Memorial Cairn at (${spot.x},${spot.y}) honoring ${pm.name}.`, 'life', { pos: [spot.x, spot.y], npcId: this.id });
      }
      this._didStationaryWork = true;
      this.moveCooldown = 6;
      return true;
    }

    if (!this.moveAdjacentTo(world, spot.x, spot.y)) {
      this.blacklistTarget(world, spot.x, spot.y, 220);
      pm._failHits = (pm._failHits || 0) + 1;
      if (pm._failHits >= 2) this.pendingMemorial = null;
      return false;
    }
    this.action = `Placing cairn for ${pm.name}`;
    return true;
  },

  trySituationalReflection(world) {
    if (this.isOffMapOrOut(world) || !world.inBounds(this.x, this.y) || this.thoughtCooldown > 0 || Math.random() > 0.038) return false;
    const sit = this.situation;
    const cur = world.grid[this.y][this.x];

    if (this.griefTimer > 0 && this.griefTargetName) {
      this.say(`Still hard to believe ${this.griefTargetName} is gone...`, 'thought', false, 'Mourning a lost loved one...');
      return true;
    }
    if (world.season === 'Autumn' && (this.dna.caution > 0.35 || this.memory.coldFear > 0.25) && Math.random() < 0.45) {
      this.say(Sim.pickBark(SOCIAL_BARKS_WINTER_PREP, this, world, 17), 'thought', false);
      return true;
    }
    if (world.season === 'Winter' && cur.isIndoors && sit.campFoodPerPerson >= 3) {
      this.say('Deep frost outside... cured rations are keeping us alive.', 'social', false);
      return true;
    }
    if (world.weather === 'Rain' && cur.isIndoors) {
      this.say(this.wantsStone()
        ? 'Nasty storm out there—glad we built in stone.'
        : 'Steady rain outside... thankful for a dry roof.', 'thought', false);
      return true;
    }
    if (sit.campFoodPerPerson < 0.85 && Sim.NPCHelpers.countEdibleFood(this.inventory) === 0 && world.day > 3) {
      this.say('Food stores are getting thin... need to be careful.', 'danger', false);
      return true;
    }
    if (world.weather === 'Drought' && this.memory.fireFear >= 0.35) {
      this.say(Sim.pickBark(SOCIAL_BARKS_DROUGHT, this, world, 19), 'thought', false);
      return true;
    }
    if (sit.hasHome && sit.campFoodPerPerson >= 6.0 && this.hunger > 68) {
      if (this.childIds.length > 0 && Math.random() < 0.5) {
        this.say('Good to see the kids growing up safe.', 'social', false);
      } else {
        this.say('Stores are full and the house is warm. We made it.', 'eureka', false);
      }
      return true;
    }
    return false;
  },

  trySocialConversation(world, npcs) {
    if (this.isOffMapOrOut(world)) return false;
    if (world.activeCases.length > 0 && !this.isSleeping && Math.random() < 0.16) {
      if (this.spreadMurderGossip(world, npcs)) return true;
    }
    // v1.2.1: Opportunistic 0-detour passing lobby bark when already within 2 tiles of a seated Council official!
    const isNightCurfew = this.getDailyPhase ? (this.getDailyPhase(world) === 'night') : (world.hour >= 22 || world.hour < 6);
    if (!isNightCurfew && this.hunger >= 45 && this.warmth >= 50 &&
        world.council && world.council.formed && !this.isSleeping &&
        this.getStage() !== 'Child' && !this.isExiled && !this.isImprisoned &&
        world.tickCount >= (this._lobbyCooldownUntil || 0) && Math.random() < 0.22) {
      if (this.tryOpportunisticPassingLobby && this.tryOpportunisticPassingLobby(world, npcs)) {
        return true;
      }
    }
    if (this.convoCooldown > 0 || this.thoughtCooldown > 0 || this.isSleeping || Math.random() > 0.055) return false;

    for (let i = 0; i < npcs.length; i++) {
      const other = npcs[i];
      if (!other || other === this || other.isOffMapOrOut(world) || other.isImprisoned || other.isSleeping) continue;
      if (other.combatTargetId > 0 || other.fleeTarget) continue;
      if (other.convoCooldown > 0 || other.thoughtCooldown > 15) continue;
      const dist = Math.abs(other.x - this.x) + Math.abs(other.y - this.y);
      if (dist > 3) continue;

      const tr = this.getTrust(other.id);
      const sway = this.hasTrait('silver_tongued') ? 2.0 : 1.0;

      // v3.1.0: Data-driven Trait Friction & Affinity compatibility matrix (throttled mutual trust drift)
      if (Sim.evaluateTraitCompatibility &&
          world.tickCount >= (this._traitCompatCdUntil || 0) &&
          world.tickCount >= (other._traitCompatCdUntil || 0)) {
        const compat = Sim.evaluateTraitCompatibility(this, other, _socialCompatBuf);
        if (compat.frictionCount > 0) {
          const fDelta = Math.max(-0.045, compat.trustDelta);
          this.adjustTrust(other.id, fDelta);
          other.adjustTrust(this.id, fDelta);
          this._traitCompatCdUntil = world.tickCount + 240;
          other._traitCompatCdUntil = world.tickCount + 240;
          if (world.day >= 2 && tr < 0.08 && Math.random() < 0.45) {
            this.say(`Your habits grate on my nerves, ${other.name}.`, 'thought', true, 'Trait friction eroded trust.');
            other.say('Mind your own business.', 'thought', true);
            this.startConvoLink(other, 30, 'danger');
            return true;
          }
        } else if (compat.affinityCount > 0) {
          const aDelta = Math.min(0.055, compat.trustDelta) * (sway > 1 ? 1.25 : 1.0);
          this.adjustTrust(other.id, aDelta);
          other.adjustTrust(this.id, aDelta);
          this._traitCompatCdUntil = world.tickCount + 240;
          other._traitCompatCdUntil = world.tickCount + 240;
          if (tr >= -0.05 && Math.random() < 0.45) {
            this.say(`Always glad to work alongside you, ${other.name}!`, 'social', true, 'Shared trait affinity boosted trust.');
            other.say('Likewise, friend!', 'social', true);
            if (this.adjustFun) this.adjustFun(2);
            if (other.adjustFun) other.adjustFun(2);
            if (this.adjustPsyche) this.adjustPsyche(2);
            if (other.adjustPsyche) other.adjustPsyche(2);
            this.startConvoLink(other, 36, 'social');
            return true;
          }
        }
      }

      // 1. Comforting a grieving neighbor or family member
      if (other.griefTimer > 0 && other.griefTargetName && tr >= 0) {
        this.say(`I miss ${other.griefTargetName} too, ${other.name}.`, 'social', true, 'Comforted a grieving peer.');
        other.say("Glad I'm not alone.", 'social', true, "Glad I'm not alone.");
        other.griefTimer = Math.max(0, other.griefTimer - (this.calling === 'Hearth Priest' ? 85 : 45));
        this.adjustTrust(other.id, 0.08 * sway);
        other.adjustTrust(this.id, 0.12 * sway);
        if (this.adjustFun) this.adjustFun(3);
        if (other.adjustFun) other.adjustFun(3);
        this.startConvoLink(other, 40, 'social');
        return true;
      }

      // 2. Grudge tension warning — Brawlers escalate bitter arguments into non-lethal fist/club fights (respecting Day 2+ & 300-tick post-brawl truce)!
      if (world.day >= 2 && tr < -0.35 && this.hasTrait('brawler') && !this.hasTrait('pacifist') && other.getStage() !== 'Child' &&
          this.hp >= 55 && other.hp >= 42 && !other.isCondemned && !other.isYieldingState() &&
          !(world && world.isOnBrawlTruce && world.isOnBrawlTruce(this, other)) &&
          Math.random() < 0.45) {
        if (world && world.recordBrawlTruce) world.recordBrawlTruce(this, other, 300);
        this.combatTargetId = other.id;
        this.combatTimer = 20;
        this.isNonLethalBrawl = true;
        if (world && world.stats) world.stats.skirmishes++;
        this.say(`Enough of your glare, ${other.name}—put 'em up!`, 'danger', true, 'Brawler started a non-lethal fight!');
        other.say('Back off!!', 'danger', true);
        this.startConvoLink(other, 32, 'danger');
        return true;
      }
      if (tr < -0.30) {
        const sameClanPeace = this.isSameClanFaction && this.isSameClanFaction(world, other) &&
          this.shouldAllowTurfConflict && !this.shouldAllowTurfConflict(world, other, this, 0);
        if (!sameClanPeace) {
          this.say(`Keep your distance from our stores, ${other.name}.`, 'danger', true, 'Warned a distrusted rival.');
          other.say(Sim.pickBark(SOCIAL_BARKS_AWKWARD, other, world, 23), 'thought', true, 'Easy... just passing through.');
          this.startConvoLink(other, 34, 'danger');
          return true;
        }
      }

      // v3.5.0: Friendly Pet Spars in Plaza / Mead Hall & Veruses Panes abrasive trust drift
      if ((this.petId || 0) > 0 && (other.petId || 0) > 0 && Sim.Pets &&
          ((world.isInsideTavern && world.isInsideTavern(this.x, this.y)) ||
           (world.townMootPoint && Math.abs(this.x - world.townMootPoint.x) + Math.abs(this.y - world.townMootPoint.y) <= 10))) {
        if (Sim.Pets.tryFriendlyPetSpar(this, other, world, world.log)) return true;
      }
      if ((this.specialGuestId === 'veruses_panes' || other.specialGuestId === 'veruses_panes') && this.adjustTrust) {
        this.adjustTrust(other.id, -0.03);
        if (other.adjustTrust) other.adjustTrust(this.id, -0.03);
      }

      // 3. Partner warmth
      if (this.partnerId === other.id) {
        this.say(`Good life we built here, ${other.name}.`, 'social', true, 'Shared a quiet moment with partner.');
        other.say('Nowhere else I would rather be.', 'social', true, 'Nowhere else I would rather be.');
        this.adjustTrust(other.id, 0.05 * sway);
        other.adjustTrust(this.id, 0.05 * sway);
        if (this.adjustPsyche) this.adjustPsyche(3.5);
        if (other.adjustPsyche) other.adjustPsyche(3.5);
        if (this.adjustFun) this.adjustFun(3);
        if (other.adjustFun) other.adjustFun(3);
        this.startConvoLink(other, 38, 'social');
        return true;
      }

      // 4. Child & Parent check-in
      const isMyKid = other.getStage() === 'Child' && other.parentIds &&
                      (other.parentIds[0] === this.id || other.parentIds[1] === this.id);
      if (isMyKid) {
        this.say(`Stay close to the village, little ${other.name}.`, 'social', true, 'Checked on their child.');
        other.say('I will! Look what I learned!', 'social', true, 'I will! Look what I learned!');
        this.adjustTrust(other.id, 0.06 * sway);
        other.adjustTrust(this.id, 0.06 * sway);
        if (this.adjustFun) this.adjustFun(3);
        if (other.adjustFun) other.adjustFun(3);
        this.startConvoLink(other, 36, 'social');
        return true;
      }

      // 5. Friendly neighbor check-in
      if (tr >= 0.15) {
        this.say(`${other.name}! ${Sim.pickBark(SOCIAL_BARKS_QUIET, this, world, 29)}`, 'social', true, 'Friendly check-in with neighbor.');
        other.say('Best kind of day.', 'social', true, 'Best kind of day.');
        this.adjustTrust(other.id, 0.04 * sway);
        other.adjustTrust(this.id, 0.04 * sway);
        if (this.adjustPsyche) this.adjustPsyche(3.0);
        if (other.adjustPsyche) other.adjustPsyche(3.0);
        if (this.adjustFun) this.adjustFun(3);
        if (other.adjustFun) other.adjustFun(3);
        this.startConvoLink(other, 36, 'social');
        return true;
      }
    }
    return false;
  },

  stepLeisureAndSocial(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return false;
    const T = Sim.CONFIG.TILES;
    const sit = this.situation;
    if (this._benchPropId > 0 && this.stepBenchRestAndParkAdmire && this.stepBenchRestAndParkAdmire(world, npcs, log)) {
      return true;
    }

    // -1.5. v1.1.9: Caretaker / Peacemaker prisoner ration delivery & counseling at the Stone Gaol bars!
    if (world.gaolEstateId > 0 && !this.isExiled && !this.isCondemned && !this.isImprisoned) {
      if ((this.hasTrait('caretaker') || this.calling === 'Watchman' || this.calling === 'Healer') &&
          this.tryDeliverPrisonerRation && this.tryDeliverPrisonerRation(world, npcs, log)) {
        return true;
      }
      if ((this.calling === 'Hearth Priest' || this.hasTrait('peacemaker') || this.hasTrait('caretaker')) &&
          this.tryCounselPrisoner && this.tryCounselPrisoner(world, npcs, log)) {
        return true;
      }
    }
    if (!this.hasActiveWorkErrand(world) && (this.isDuskSocialWindow(world) || this.getTier3FanaticTag(world, npcs)) &&
        this.tryMediateNeighborFeud && Math.random() < 0.25) {
      if (this.tryMediateNeighborFeud(world, npcs, log)) return true;
    }

    // -1. v1.1.8: Branch surplus grown G2+ adults out of overcrowded manors (> 2 * roomCount), pave busy trade roads, or squat if unhoused Drifter/Exile!
    if (!this.hasActiveWorkErrand(world) && this.homeRoomId > 0 && this.tryBranchOvercrowdedHousehold &&
        this.tryBranchOvercrowdedHousehold(world, npcs, log)) {
      return true;
    }
    if (this.homeRoomId <= 0 && (this.isExiled || this.calling === 'Drifter') && this.tryIllicitSquat &&
        this.tryIllicitSquat(world, npcs, log)) {
      return true;
    }
    if (!this.isExiled && !this.isCondemned &&
        (this._roadJob || this._errandDomain === 'cobble_road' ||
         this.calling === 'Mason' || this.hasTrait('pathfinder') || this.hasTrait('master_mason') ||
         this.isCommonfolk || this.calling === 'Villager' || this.calling === 'Laborer' || this.calling === 'Builder') &&
        this.tryPaveCobbleRoad && this.tryPaveCobbleRoad(world, npcs, log)) {
      return true;
    }

    // 0. Continue an already-started unified dusk return home so villagers don't flip-flop between dusk return & stroll!
    if (world.tickCount < (this._duskHearthCommitUntil || 0) ||
        (this._actLockDomain === 'dusk_hearth' && world.tickCount < (this._actLockUntil || 0))) {
      return false;
    }
    if (sit.hasHome && world.inBounds(this.houseX, this.houseY) && world.tickCount < (this._duskStrollUntil || 0) && !this.hasActiveWorkErrand(world)) {
      const curDuskT = world.grid[this.y] && world.grid[this.y][this.x];
      const inHomeFloor = Boolean(
        curDuskT && curDuskT.isIndoors && curDuskT.roomId === this.homeRoomId &&
        curDuskT.type !== T.LOFT_STAIRS && !(Sim.isAnyDoorTile && Sim.isAnyDoorTile(curDuskT.type))
      );
      if (inHomeFloor) {
        this._duskStrollUntil = 0;
        this._indoorDwellUntil = Math.max(this._indoorDwellUntil || 0, world.tickCount + 40);
      } else if (this.isHomeRoomBloodiedForMe && this.isHomeRoomBloodiedForMe(world)) {
        this._duskStrollUntil = 0;
        if (this.seekAlternateShelterFromCorpse) return this.seekAlternateShelterFromCorpse(world, npcs, log, false);
      } else {
        const hRm = (this.homeRoomId > 0 && world.getRoomById) ? world.getRoomById(this.homeRoomId) : null;
        const boardingHold = Boolean(this.inLodging || (this._actLockDomain === 'boarding_evening' && world.tickCount < (this._actLockUntil || 0)) || (hRm && hRm.isBoardingHallRoom));
        const meadHold = Boolean(
          this._eveningDestKind === 'mead_hall' && world.tickCount < (this._eveningDestUntil || 0) &&
          world.tavern && world.tavernEstateId > 0 && this.warmth >= 26 && this.hunger >= 32 &&
          !(world.estateHasBloodiedCorpse && !this.hasTrait('bloodthirsty') && world.estateHasBloodiedCorpse(world.tavernEstateId))
        );
        if (!boardingHold && !meadHold) {
          const anchorX = (hRm && hRm.cx) ? hRm.cx : this.houseX;
          const anchorY = (hRm && hRm.cy) ? hRm.cy : this.houseY;
          const openSpot = (world.findOpenIndoorFloorTile && hRm)
            ? world.findOpenIndoorFloorTile(this.homeRoomId, anchorX, anchorY, npcs, this.id)
            : null;
          const destX = openSpot ? openSpot.x : anchorX;
          const destY = openSpot ? openSpot.y : anchorY;
          if (this.moveToward(world, destX, destY)) {
            this._eveningDestKind = 'home_hearth';
            this._eveningDestUntil = Math.max(this._eveningDestUntil || 0, world.tickCount + 80);
            this.setActivityLock('dusk_hearth', world.tickCount + 60, destX, destY, 'dusk_hearth');
            this.action = 'Returning to hearth for evening';
            return true;
          }
          this._duskStrollUntil = 0;
        }
      }
    }

    // 1. Occasionally pause at a nearby Memorial Cairn to remember the fallen (only when idle / not mid-errand or retreating)
    if (!this.hasActiveWorkErrand(world) &&
        !(this.wouldTriggerWeatherOrDuskRetreat && this.wouldTriggerWeatherOrDuskRetreat(world)) &&
        Math.random() < 0.045) {
      const cairnPos = this.findNearestReachableTile(world, T.MEMORIAL, 10, (t) => Boolean(t.memorialFor));
      if (cairnPos) {
        const d = Math.abs(cairnPos.x - this.x) + Math.abs(cairnPos.y - this.y);
        const mName = world.grid[cairnPos.y][cairnPos.x].memorialFor;
        if (d <= 1) {
          this.action = `Remembering ${mName} at cairn`;
          this._didStationaryWork = true;
          this.say(`Thinking about ${mName}...`, 'thought', false, 'Thinking about a lost loved one...');
          this.moveCooldown = 6;
          return true;
        }
        if (this.moveToward(world, cairnPos.x, cairnPos.y)) {
          this.action = `Walking to ${mName}'s cairn`;
          return true;
        }
      }
    }

    // 2. Voice occasional sentient reflection on settlement prosperity, storms, or scarcity
    this.trySituationalReflection(world);

    // 2b. Active Courtship & Household Bonding for unpartnered marriage-eligible Adults (only when not mid-errand)!
    if (!this.hasActiveWorkErrand(world) && this.isMarriageEligible() && !this.partnerId && !this.isExiled && this.reproCooldown <= 0 && this.hunger > 65 && this.warmth > 60) {
      if (this.tryCourtship(world, npcs, log)) return true;
    }

    // 2c. Civic Fun Props, Entertainer audience & Plaza Notice Board / Market Stall visits
    if (((world._bardStages && world._bardStages.length > 0) ||
         (world._diceTables && world._diceTables.length > 0) ||
         (world._archeryButts && world._archeryButts.length > 0) ||
         (world._hnefataflTables && world._hnefataflTables.length > 0) ||
         (world._storyFirepits && world._storyFirepits.length > 0) ||
         (world._sparringDummies && world._sparringDummies.length > 0) ||
         (world._quoitsPits && world._quoitsPits.length > 0) ||
         (world._maypoles && world._maypoles.length > 0) ||
         (world.unlockedBowlingProp && world.playerProps && world.playerProps.length > 0)) &&
        !this.isExiled && !this.isImprisoned && !this.inPillory && !this.isCondemned &&
        this.inArenaBoutId === 0 && !this.hasActiveWorkErrand(world) &&
        this.hunger >= 40 && this.warmth >= 38 && !this.warmingUpIndoors &&
        ((this.fun ?? 65) < 74 || world.hour >= 16.0) &&
        this.stepEntertainmentPropVisit && this.stepEntertainmentPropVisit(world, npcs, log)) {
      return true;
    }
    if (!this.isExiled && !this.isImprisoned && !this.inPillory && !this.isCondemned &&
        this.inArenaBoutId === 0 && !this.hasActiveWorkErrand(world) &&
        this.hunger >= 36 && this.warmth >= 36 && !this.warmingUpIndoors) {
      if (this.stepWatchEntertainer && this.stepWatchEntertainer(world, npcs, log)) return true;
      if (this.stepPlazaLandmarkSocial && this.stepPlazaLandmarkSocial(world, npcs, log)) return true;
    }

    // 3. Introverts / Hermits / Recluses: take a quiet walk when crowded!
    const isReclusive = this.hasTrait('recluse') || this.dna.sociability < 0.35;
    const crowdTrigger = this.hasTrait('recluse') ? 2 : 4;
    if (isReclusive && (sit.nearbyPeers >= crowdTrigger || this.mood === 'Crowded' || this.quietWalkTarget)) {
      if (this.stepExitIndoorsFirst(world, 'Stepping outside for a quiet walk')) {
        return true;
      }
      if (!this.quietWalkTarget) {
        const angle = Math.random() * Math.PI * 2;
        const qx = Math.max(2, Math.min(world.w - 3, Math.round(this.x + Math.cos(angle) * 11)));
        const qy = Math.max(2, Math.min(world.h - 3, Math.round(this.y + Math.sin(angle) * 8)));
        const qt = world.inBounds(qx, qy) ? world.grid[qy][qx] : null;
        if (qt && qt.type.walkable && !qt.isIndoors && !qt.frontierLocked && (!world.isTileUnlocked || world.isTileUnlocked(qx, qy))) {
          this.quietWalkTarget = { x: qx, y: qy, ticks: 20 };
          if (this.thoughtCooldown <= 0 && Math.random() < 0.35) {
            this.say('Too noisy around here... taking a quiet walk.', 'thought', false);
          }
        }
      }
      if (this.quietWalkTarget) {
        this.quietWalkTarget.ticks--;
        const d = Math.abs(this.quietWalkTarget.x - this.x) + Math.abs(this.quietWalkTarget.y - this.y);
        if (this.quietWalkTarget.ticks <= 0 || d <= 1 || world.hour >= 19.5) {
          this.quietWalkTarget = null;
        } else if (this.moveToward(world, this.quietWalkTarget.x, this.quietWalkTarget.y)) {
          this.action = 'Taking a quiet walk alone';
          this.moveCooldown = 3;
          return true;
        } else {
          this.quietWalkTarget = null;
        }
      }
    }

    // 4. Craftsmen / Caretakers: light maintenance ONLY if an actual wall, door, or bridge is < 75% integrity
    const activeLightMaint = (this._errandDomain === 'village_masonry' && world.tickCount < this._errandUntil) ||
                             this._justArrivedAction === 'Walking to patch worn woodwork';
    if (activeLightMaint || (this.dna.industriousness > 0.45 && Math.random() < 0.28)) {
      if (this.stepLightMaintenance(world, log)) return true;
    }

    // 5. Trigger natural 2-way conversations with nearby peers (Gossips hop between hearths to relay news when idle!)
    this.trySocialConversation(world, npcs);
    if (!this.hasActiveWorkErrand(world) && (this.isDuskSocialWindow(world) || this.getTier3FanaticTag(world, npcs)) &&
        this.tryLobbyCouncilOfficial && Math.random() < 0.36) {
      if (this.tryLobbyCouncilOfficial(world, npcs, log, Boolean(this.getTier3FanaticTag(world, npcs)))) {
        return true;
      }
    }
    const socialPhase = this.getDailyPhase ? this.getDailyPhase(world) : 'dusk';
    const busyWorkAction = /^(Tending cultivated|Harvesting|Foraging|Quarrying|Cutting|Provisioning|Taking berries|Hauling harvest|Checking drying|Heading to tend|Heading to build|Walking to reinforce)/.test(this.action || '');
    const hasBusyDayWork = this.hasActiveWorkErrand(world) ||
      (this.isHarvestHaulLocked && this.isHarvestHaulLocked(world)) ||
      Boolean(this.homeProject) || Boolean(this.bridgeTarget) || busyWorkAction;

    const holdingGossipWalk = world.tickCount < (this._gossipHearthUntil || 0) && this._gossipHearthSpot;
    const curGossipTile = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    const tooColdForOutdoorGossip = curGossipTile && !curGossipTile.isIndoors && (this.warmth < 35 || (world.ambientTemp < 0 && curGossipTile.temp < 16));
    if (!tooColdForOutdoorGossip && !(socialPhase === 'day' && hasBusyDayWork) && !this.hasActiveWorkErrand(world) &&
        this.hasTrait('gossip') &&
        !(this.shouldStaySheltered && this.shouldStaySheltered(world)) &&
        (holdingGossipWalk || (socialPhase !== 'day' && world.tickCount >= (this._gossipCooldownUntil || 0) && Math.random() < 0.32))) {
      const otherHearth = holdingGossipWalk
        ? this._gossipHearthSpot
        : (this.findNearestReachableTile(world, T.HEARTH, 24, (t) => {
             if (!(world.isFireLit ? world.isFireLit(t) : t.fuel > 0) || t.roomId === this.homeRoomId) return false;
             if (!this.isCommonfolk && t.isIndoors && t.roomId > 0 && world.rooms &&
                 world.rooms[t.roomId - 1] && world.rooms[t.roomId - 1].isBoardingHallRoom) return false;
             return true;
           }) ||
           this.findNearestReachableTile(world, T.CAMPFIRE, 24, (t) => world.isFireLit ? world.isFireLit(t) : t.fuel > 0));
      if (otherHearth) {
        const d = Math.abs(otherHearth.x - this.x) + Math.abs(otherHearth.y - this.y);
        const sameRm = !this.isInSameIndoorRoomAs || this.isInSameIndoorRoomAs(world, otherHearth.x, otherHearth.y);
        const standSpot = (this.findIndoorStandTileNear && world.grid[otherHearth.y][otherHearth.x].isIndoors)
          ? this.findIndoorStandTileNear(world, otherHearth.x, otherHearth.y)
          : otherHearth;
        if (standSpot && this.x === standSpot.x && this.y === standSpot.y) {
          this._gossipHearthUntil = 0;
          this._gossipHearthSpot = null;
          this._gossipCooldownUntil = world.tickCount + 240;
          this.gossipNearFire(npcs, log);
          return true;
        }
        if ((d > 2 || !sameRm) && standSpot && this.moveToward(world, standSpot.x, standSpot.y)) {
          this._gossipHearthSpot = otherHearth;
          this._gossipHearthUntil = world.tickCount + 120;
          this.action = 'Visiting hearths to share gossip';
          return true;
        } else if (d <= 2 && sameRm) {
          this._gossipHearthUntil = 0;
          this._gossipHearthSpot = null;
          this._gossipCooldownUntil = world.tickCount + 240;
          this.gossipNearFire(npcs, log);
        } else {
          this._gossipHearthUntil = 0;
          this._gossipHearthSpot = null;
          this._gossipCooldownUntil = world.tickCount + 180;
        }
      }
    }

    // 6. Socializers (> 0.55 sociability) or Lonely villagers visit partner, children, or a trusted friend (never pulling rain-sheltered villagers back outside!)
    const rainHoldSocial = Boolean((this.shouldStaySheltered && this.shouldStaySheltered(world)) || (world.weather === 'Rain' && world.tickCount < (this._rainShelterUntil || 0)));
    const allowDaySocialVisit = socialPhase !== 'day' ||
      (!hasBusyDayWork && (
        this.hasTrait('slothful') || this.hasTrait('glutton') ||
        this.getStage() === 'Elder' || this.mood === 'Lonely'
      ));
    if (allowDaySocialVisit && !this.hasActiveWorkErrand(world) && (this.dna.sociability > 0.55 || this.mood === 'Lonely')) {
      let companion = null;
      let bestScore = -999;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.isSleeping) continue;
        if (rainHoldSocial) {
          const ot = world.inBounds(o.x, o.y) ? world.grid[o.y][o.x] : null;
          if (!ot || !ot.isIndoors) continue;
          const myT = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
          const sameRm = Boolean(myT && myT.isIndoors && myT.roomId > 0 && myT.roomId === ot.roomId);
          if (!sameRm) continue;
        }
        const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
        if (d > 20) continue;
        const isPartner = this.partnerId === o.id;
        const isKid = o.parentIds && (o.parentIds[0] === this.id || o.parentIds[1] === this.id);
        const tr = this.getTrust(o.id);
        if (!isPartner && !isKid && tr < 0.12) continue;
        const score = (isPartner ? 18 : (isKid ? 15 : tr * 14)) - d * 0.4;
        if (score > bestScore) {
          bestScore = score;
          companion = o;
        }
      }

      if (companion) {
        const d = Math.abs(companion.x - this.x) + Math.abs(companion.y - this.y);
        if (d > 2) {
          if (this.moveToward(world, companion.x, companion.y)) {
            this.action = this.mood === 'Lonely' ? `Seeking out ${companion.name}` : `Visiting ${companion.name}`;
            if (this.mood === 'Lonely' && this.thoughtCooldown <= 0 && Math.random() < 0.25) {
              this.say(`Going to see how ${companion.name} is doing.`, 'social', false, 'Going to visit a friend.');
            }
            return true;
          }
        } else {
          this.isolatedTicks = 0;
          const isKid = companion.getStage() === 'Child';
          this.action = isKid ? `Watching ${companion.name} play` : `Chatting with ${companion.name}`;
          this._didStationaryWork = true;
          this.trySocialConversation(world, npcs);
          this.moveCooldown = 5;
          return true;
        }
      }
    }

    // v3.5.0: Autonomous wildlife taming (enabled village-wide while Cash Etchem lives in valley)
    if ((world._activeGuestCount || 0) > 0 && !this.isExiled && !this.isImprisoned &&
        this.getStage() !== 'Child' && !this.hasActiveWorkErrand(world) &&
        this.hunger >= 45 && this.warmth >= 45 &&
        Sim.Pets && Sim.Pets.tryTameNearbyWildlife(this, world, npcs, log)) {
      return true;
    }

    // 7. Gentle peaceful leisure stroll around home or town square (only when idle & outside 40-tick outdoor dwell commitment!)
    if (this.isHarvestHaulLocked && this.isHarvestHaulLocked(world)) return false;
    if (!this.hasActiveWorkErrand(world) && sit.hasHome && world.inBounds(this.houseX, this.houseY) &&
        Math.abs(this.x - this.houseX) + Math.abs(this.y - this.houseY) > 7 &&
        world.hour >= 18.0 && world.tickCount >= (this._outdoorCommitUntil || 0)) {
      if (this.isHomeRoomBloodiedForMe && this.isHomeRoomBloodiedForMe(world)) {
        this._duskStrollUntil = 0;
        if (this.seekAlternateShelterFromCorpse && this.seekAlternateShelterFromCorpse(world, npcs, log, false)) return true;
      } else {
        const hRm = (this.homeRoomId > 0 && world.getRoomById) ? world.getRoomById(this.homeRoomId) : null;
        const boardingHold = Boolean(this.inLodging || (this._actLockDomain === 'boarding_evening' && world.tickCount < (this._actLockUntil || 0)) || (hRm && hRm.isBoardingHallRoom));
        const meadHold = Boolean(
          this._eveningDestKind === 'mead_hall' && world.tickCount < (this._eveningDestUntil || 0) &&
          world.tavern && world.tavernEstateId > 0 && this.warmth >= 26 && this.hunger >= 32 &&
          !(world.estateHasBloodiedCorpse && !this.hasTrait('bloodthirsty') && world.estateHasBloodiedCorpse(world.tavernEstateId))
        );
        if (!boardingHold && !meadHold) {
          const anchorX = (hRm && hRm.cx) ? hRm.cx : this.houseX;
          const anchorY = (hRm && hRm.cy) ? hRm.cy : this.houseY;
          const openSpot = (world.findOpenIndoorFloorTile && hRm)
            ? world.findOpenIndoorFloorTile(this.homeRoomId, anchorX, anchorY, npcs, this.id)
            : null;
          const destX = openSpot ? openSpot.x : anchorX;
          const destY = openSpot ? openSpot.y : anchorY;
          if (this.moveToward(world, destX, destY)) {
            this._eveningDestKind = 'home_hearth';
            this._eveningDestUntil = Math.max(this._eveningDestUntil || 0, world.tickCount + 80);
            this.setActivityLock('dusk_hearth', world.tickCount + 60, destX, destY, 'dusk_hearth');
            this._duskStrollUntil = 0;
            this.action = 'Returning to hearth for evening';
            return true;
          }
        }
      }
    }

    const cfCalmOut = this.isCommonfolk && !this._shelteringIndoors &&
      world.hour >= 6.0 && world.hour < 21.0 && world.weather !== 'Snow' && this.warmth >= 55;
    if (this.hunger >= 15 && sit.hasHome && !cfCalmOut && (world.season === 'Winter' || world.weather === 'Snow' || world.weather === 'Rain' || this.warmth < 68) &&
        this.stepIndoorHomeLife && this.stepIndoorHomeLife(world, npcs, log)) {
      return true;
    }
    if (this.getStage() !== 'Child' && !this.isExiled && !this.isCondemned && !this.isImprisoned &&
        world.tavern && world.tavernEstateId > 0 &&
        world.hour >= 17.5 && world.hour < 23.0 && this.stepTavernPatronage && this.stepTavernPatronage(world, npcs, log)) {
      return true;
    }

    // v2.1.0 Public spectacles & fun props (Arena spectating, Pillory tomato throwing, Dice/Bard/Archery)
    if (!this.isExiled && !this.isImprisoned && !this.inPillory && !this.isCondemned && this.inArenaBoutId === 0) {
      if (world.activeArenaBout && this.stepArenaSpectating && this.stepArenaSpectating(world, npcs, log)) return true;
      if (this.tryThrowTomatoAtPillory && this.tryThrowTomatoAtPillory(world, npcs, log)) return true;
      if (world.marketDay && world.marketDay.active && world.marketDay.phase === 'open' &&
          this.stepMarketDayVisit && this.stepMarketDayVisit(world, npcs, log)) {
        return true;
      }
      if (((this.fun ?? 65) < 74 || world.hour >= 16.5) && this.stepEntertainmentPropVisit && this.stepEntertainmentPropVisit(world, npcs, log)) {
        return true;
      }
      if (this.stepBenchRestAndParkAdmire && this.stepBenchRestAndParkAdmire(world, npcs, log)) {
        return true;
      }
      if (this.stepFestiveDecorating && this.stepFestiveDecorating(world, npcs, log)) {
        return true;
      }
    }

    // v1.9.0a (?v=193): Commonfolk fan out across staggered map-zone waypoints with proximity tasks (no square clumping!)
    if (this.isCommonfolk && !this.isExiled && !this.isImprisoned &&
        this.stepCommonfolkAmbientRoam && this.stepCommonfolkAmbientRoam(world, npcs, log)) {
      return true;
    }

    // v1.6.0 Populated Leisure & Civic/Home Dwell Hysteresis (60-90 ticks instead of 1-tile wilderness wander)
    if (!this.isExiled && this.calling !== 'Drifter') {
      if (world.tickCount < (this._leisureDwellUntil || 0) &&
          world.inBounds(this._leisureSpotX, this._leisureSpotY)) {
        const ld = Math.abs(this._leisureSpotX - this.x) + Math.abs(this._leisureSpotY - this.y);
        const lSameRm = !this.isInSameIndoorRoomAs || this.isInSameIndoorRoomAs(world, this._leisureSpotX, this._leisureSpotY);
        if (ld <= 2 && lSameRm) {
          this.action = this._leisureSpotLabel || 'Relaxing quietly';
          this._didStationaryWork = true;
          this.trySocialConversation(world, npcs);
          this.gossipNearFire(npcs, log);
          this.moveCooldown = 6;
          return true;
        }
        const lStand = (this.findIndoorStandTileNear && world.grid[this._leisureSpotY][this._leisureSpotX].isIndoors)
          ? (this.findIndoorStandTileNear(world, this._leisureSpotX, this._leisureSpotY) || { x: this._leisureSpotX, y: this._leisureSpotY })
          : { x: this._leisureSpotX, y: this._leisureSpotY };
        if (this.moveToward(world, lStand.x, lStand.y)) {
          this.action = this._leisureSpotMoveLabel || this._leisureSpotLabel || 'Heading to relax';
          return true;
        }
        this._leisureDwellUntil = 0;
      }

      // 1. Active Hearth Priest gathering nearby
      if (!isReclusive && Math.random() < (this.isCommonfolk ? 0.65 : 0.35) && npcs) {
        for (let pi = 0; pi < npcs.length; pi++) {
          const pr = npcs[pi];
          if (!pr || pr === this || pr.isOffMapOrOut(world) || pr.calling !== 'Hearth Priest') continue;
          if (pr.action === 'Leading hearth gathering' && (Math.abs(pr.x - this.x) + Math.abs(pr.y - this.y)) <= 18) {
            this._leisureSpotX = pr.x;
            this._leisureSpotY = pr.y;
            this._leisureSpotLabel = 'Listening to Chaplain';
            this._leisureSpotMoveLabel = 'Joining Chaplain gathering';
            this._leisureDwellUntil = world.tickCount + 70;
            if (Math.abs(pr.x - this.x) + Math.abs(pr.y - this.y) <= 2) {
              this.action = this._leisureSpotLabel;
              this._didStationaryWork = true;
              this.moveCooldown = 6;
              return true;
            }
            if (this.moveToward(world, pr.x, pr.y)) {
              this.action = this._leisureSpotMoveLabel;
              return true;
            }
            break;
          }
        }
      }

      // 2. Own furnished home hearth (Commonfolk stay social in town during calm 17:30-21:00 evenings)
      if (sit.hasHome && !cfCalmOut && (isReclusive || world.hour >= 17.5 || Math.random() < 0.48) &&
          this.stepIndoorHomeLife && this.stepIndoorHomeLife(world, npcs, log)) {
        this._leisureSpotX = this.houseX;
        this._leisureSpotY = this.houseY;
        this._leisureSpotLabel = 'Resting by home hearth';
        this._leisureSpotMoveLabel = 'Heading home to relax';
        this._leisureDwellUntil = world.tickCount + 75;
        return true;
      }

      // 3. Trusted friend/kin/partner estate hearth (Commonfolk skip private residential hearths; never walk outdoors during rain shelter)
      if (!this.isCommonfolk && !isReclusive && !rainHoldSocial && Math.random() < 0.35 && npcs) {
        for (let fi = 0; fi < npcs.length; fi++) {
          const fr = npcs[fi];
          if (!fr || fr === this || fr.isOffMapOrOut(world) || fr.isSleeping || fr.homeRoomId <= 0) continue;
          if (this.getTrust(fr.id) < 0.25 || !world.inBounds(fr.houseX, fr.houseY)) continue;
          const frEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(fr.homeRoomId) : 0;
          if (!this.hasTrait('bloodthirsty') && frEstId > 0 && world.estateHasBloodiedCorpse && world.estateHasBloodiedCorpse(frEstId)) continue;
          if ((Math.abs(fr.houseX - this.x) + Math.abs(fr.houseY - this.y)) <= 16) {
            const fStand = (this.findIndoorStandTileNear && world.grid[fr.houseY][fr.houseX].isIndoors)
              ? (this.findIndoorStandTileNear(world, fr.houseX, fr.houseY) || { x: fr.houseX, y: fr.houseY })
              : { x: fr.houseX, y: fr.houseY };
            this._leisureSpotX = fStand.x;
            this._leisureSpotY = fStand.y;
            this._leisureSpotLabel = `Visiting ${fr.name}'s hearth`;
            this._leisureSpotMoveLabel = `Heading to ${fr.name}'s hearth`;
            this._leisureDwellUntil = world.tickCount + 70;
            if (this.moveToward(world, fStand.x, fStand.y)) {
              this.action = this._leisureSpotMoveLabel;
              return true;
            }
            break;
          }
        }
      }

      // 4. Mead Hall stoop/hearth or central village lit hearth / crossroads
      const tavernBloodied = Boolean(
        !this.hasTrait('bloodthirsty') && world.tavernEstateId > 0 &&
        world.estateHasBloodiedCorpse && world.estateHasBloodiedCorpse(world.tavernEstateId)
      );
      const homeHearthLock = this._eveningDestKind === 'home_hearth' && world.tickCount < (this._eveningDestUntil || 0);
      const civicSpot = (!homeHearthLock && !tavernBloodied && world.tavern && world.tavern.stoopX >= 0 && world.inBounds(world.tavern.stoopX, world.tavern.stoopY))
        ? { x: world.tavern.stoopX, y: world.tavern.stoopY, label: 'Socializing outside Mead Hall', move: 'Heading to Mead Hall', isMeadHall: true }
        : (!homeHearthLock && !tavernBloodied && world.tavern && world.tavern.doorX >= 0 && world.inBounds(world.tavern.doorX, world.tavern.doorY + 1))
          ? { x: world.tavern.doorX, y: world.tavern.doorY + 1, label: 'Socializing outside Mead Hall', move: 'Heading to Mead Hall', isMeadHall: true }
          : null;
      const fireSpot = civicSpot || (() => {
        if (world.tickCount < (this._leisureFireScanUntil || 0)) return null;
        const fh = this.findNearestReachableTile(world, T.HEARTH, 14, (t) => {
          if (t.fuel <= 0) return false;
          if (t.isIndoors && t.roomId > 0) {
            if (!this.hasTrait('bloodthirsty') && world.roomHasBloodiedCorpse && world.roomHasBloodiedCorpse(t.roomId)) return false;
            const isBoardingRm = Boolean(world.rooms && world.rooms[t.roomId - 1] && world.rooms[t.roomId - 1].isBoardingHallRoom);
            if (!this.isCommonfolk && isBoardingRm) return false;
            if (this.isCommonfolk) {
              const rmEstId = world.getEstateIdForRoom ? world.getEstateIdForRoom(t.roomId) : 0;
              if (rmEstId !== world.tavernEstateId && !isBoardingRm) return false;
            }
          }
          return true;
        }) || this.findNearestReachableTile(world, T.CAMPFIRE, 14);
        if (!fh) {
          this._leisureFireScanUntil = world.tickCount + 35;
          return null;
        }
        return { x: fh.x, y: fh.y, label: 'Relaxing at village square', move: 'Heading to village square' };
      })();
      if (fireSpot) {
        const fsStand = (this.findIndoorStandTileNear && world.grid[fireSpot.y][fireSpot.x].isIndoors)
          ? (this.findIndoorStandTileNear(world, fireSpot.x, fireSpot.y) || fireSpot)
          : fireSpot;
        this._leisureSpotX = fsStand.x;
        this._leisureSpotY = fsStand.y;
        this._leisureSpotLabel = fireSpot.label;
        this._leisureSpotMoveLabel = fireSpot.move;
        this._leisureDwellUntil = world.tickCount + 75;
        const fsSameRm = !this.isInSameIndoorRoomAs || this.isInSameIndoorRoomAs(world, fireSpot.x, fireSpot.y);
        const curT = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
        if (Math.abs(fireSpot.x - this.x) + Math.abs(fireSpot.y - this.y) <= 2 && fsSameRm &&
            !(curT && curT.type === T.LOFT_STAIRS)) {
          if (fireSpot.isMeadHall) {
            this._eveningDestKind = 'mead_hall';
            this._eveningDestUntil = Math.max(this._eveningDestUntil || 0, world.tickCount + 80);
          }
          this.action = fireSpot.label;
          this._didStationaryWork = true;
          this.moveCooldown = 6;
          return true;
        }
        if (this.moveToward(world, fsStand.x, fsStand.y)) {
          if (fireSpot.isMeadHall) {
            this._eveningDestKind = 'mead_hall';
            this._eveningDestUntil = Math.max(this._eveningDestUntil || 0, world.tickCount + 80);
          }
          this.action = fireSpot.move;
          return true;
        }
      }
    }

    if (this.stepExitIndoorsFirst(world, 'Stepping outside to relax')) {
      return true;
    }

    const startDir = Math.floor(Math.random() * 4);
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < 4; k++) {
        const pick = DIRS_4[(startDir + k) & 3];
        const nx = this.x + pick[0];
        const ny = this.y + pick[1];
        if (this.canStepBetween(world, this.x, this.y, nx, ny) && !world.grid[ny][nx].isIndoors) {
          if (pass === 0 && this.isRivalTurfYardTile && this.isRivalTurfYardTile(world, nx, ny)) continue;
          if (pass === 0 && this.isCommonfolk && this.isPrivatePropertyForCommonfolk && this.isPrivatePropertyForCommonfolk(world, nx, ny)) continue;
          this.action = sit.hasHome ? 'Relaxing around the village' : 'Strolling peacefully';
          this.commitFootstep(world, nx, ny, 5);
          return true;
        }
      }
    }
    if (this.hasUncontrolledFireNear && this.hasUncontrolledFireNear(world, 3)) {
      this.action = 'Stepping back from blaze';
      this._didStationaryWork = false;
      this.moveCooldown = 3;
      return false;
    }
    const curTile = world.grid[this.y] && world.grid[this.y][this.x];
    this.action = (curTile && curTile.isIndoors) ? 'Resting indoors' : 'Resting quietly';
    this._didStationaryWork = true;
    this.moveCooldown = 5;
    return true;
  },

  spreadMurderGossip(world, npcs) {
    if (!world || this.isOffMapOrOut(world) || world.activeCases.length === 0 || this.getStage() === 'Child') return false;

    // v1.0.1 Fix: Select the EXACT active case where this speaker holds the strongest lead or personal stake
    // (eliminates cross-case victim-name mismatches when multiple murders are open!)
    let c = null;
    let bestCaseLead = -1;
    for (let ci = world.activeCases.length - 1; ci >= 0; ci--) {
      const cand = world.activeCases[ci];
      if (!cand || cand.resolved) continue;
      let lead = 0;
      if (this.hasTrait('silver_tongued') && (this.myMurderCases[cand.id] || cand.topSuspectId === this.id)) {
        lead = 2.0;
      } else {
        const tbl = this.suspicion[cand.id];
        if (tbl) {
          for (const idStr in tbl) {
            if (tbl[idStr] > lead) lead = tbl[idStr];
          }
        }
      }
      if (lead > bestCaseLead) {
        bestCaseLead = lead;
        c = cand;
      }
    }
    if (!c || c.resolved) return false;

    let myPrimarySuspectId = 0;
    let myPrimarySuspVal = 0.25;
    const preTbl = this.suspicion[c.id];
    if (preTbl && !this.myMurderCases[c.id]) {
      for (const idStr in preTbl) {
        if (preTbl[idStr] > myPrimarySuspVal) {
          myPrimarySuspVal = preTbl[idStr];
          myPrimarySuspectId = Number(idStr);
        }
      }
    }

    let listener = null;
    let fallbackListener = null;
    const startIdx = Math.floor(Math.random() * npcs.length);
    for (let k = 0; k < npcs.length; k++) {
      const o = npcs[(startIdx + k) % npcs.length];
      if (!o || o === this || o.isOffMapOrOut(world) || o.isImprisoned || o.isSleeping || o.getStage() === 'Child') continue;
      if (Math.abs(o.x - this.x) + Math.abs(o.y - this.y) <= 6) {
        if (myPrimarySuspectId > 0 && o.id === myPrimarySuspectId) continue;
        if (!fallbackListener) fallbackListener = o;
        if (myPrimarySuspectId <= 0 || o.getSuspicion(c.id, myPrimarySuspectId) < 0.78) {
          listener = o;
          break;
        }
      }
    }
    if (!listener) listener = fallbackListener;
    if (!listener) return false;

    const highVillageAnxiety = world.isHighVillageAnxiety && world.isHighVillageAnxiety(npcs);
    const isFanaticSpeaker = this.hasTrait('zealot') || this.hasTrait('doomsayer');
    const isPanicScapegoat = (s) => Boolean(s && (s.hasTrait('scapegoat') || s.calling === 'Drifter'));
    const isArsonCase = c.crimeType === 'arson';
    const isRacketCase = c.crimeType === 'racketeering';
    const isCultCase = c.crimeType === 'dark_cult';
    const arsonTargetShort = isArsonCase
      ? String(c.victimName || 'village homestead').replace(/\s*\([^)]*\)\s*$/, '').trim()
      : c.victimName;
    const crimeRumoredDesc = isRacketCase
      ? `${c.victimName}'s racketeering`
      : (isCultCase
        ? `${c.victimName}'s dark conspiracy`
        : (isArsonCase ? `torching ${arsonTargetShort}` : `${c.victimName}'s murder`));

    // 0a-sy. v2.0.0a Syndicate Omerta Alibi Cover: protect crewmates from suspicion and deflect onto outsiders
    if (this.societyId > 0 && this.societyType === 'syndicate' && !this.societyExposed &&
        !this.onCd(Sim.CD.OMERTA_RUMOR, world.tickCount)) {
      let protectedMate = null;
      for (let mi = 0; mi < npcs.length; mi++) {
        const m = npcs[mi];
        if (!m || !m.alive || m === this || m.id === this.id || m === listener || m.societyId !== this.societyId) continue;
        if (m.id === c.topSuspectId || m.id === c.killerId || listener.getSuspicion(c.id, m.id) >= 0.20) {
          protectedMate = m;
          break;
        }
      }
      if (protectedMate) {
        let decoy = null;
        let decoyScore = -999;
        for (let di = 0; di < npcs.length; di++) {
          const s = npcs[di];
          if (!s || s.isOffMapOrOut(world) || s === this || s === listener || s.getStage() === 'Child') continue;
          if (s.societyId === this.societyId) continue;
          let sc = 0;
          if (s.calling === 'Drifter' || s.isExiled) sc += 4;
          if (s.hasTrait('scapegoat')) sc += 3;
          sc -= this.getTrust(s.id) * 2;
          if (sc > decoyScore) {
            decoyScore = sc;
            decoy = s;
          }
        }
        if (decoy) {
          this.setCd(Sim.CD.OMERTA_RUMOR, world.tickCount + 180);
          listener.addSuspicion(c.id, protectedMate.id, -0.28, null);
          listener.addSuspicion(c.id, decoy.id, 0.26, null);
          if (Sim.Logger) {
            Sim.Logger.record('RUMOR', `Syndicate Omerta: ${this.name} shielded ${protectedMate.name} and steered suspicion toward ${decoy.name}`, {
              caseId: c.id,
              crimeType: c.crimeType || 'murder',
              speaker: this.name,
              listener: listener.name,
              protectedId: protectedMate.id,
              suspect: decoy.name,
              reason: 'syndicate_omerta'
            }, world);
          }
          if (!this.isCommonfolk && this.thoughtCooldown <= 0) {
            this.say(`${protectedMate.name} was with us all evening — check ${decoy.name} instead.`, 'social', false);
            this.startConvoLink(listener, 32, 'social');
          }
          return true;
        }
      }
    }

    // 0a. Silver-Tongued Deflection: if suspected (or secretly guilty!), deflect blame onto a Scapegoat, Drifter, or Recluse!
    if (this.hasTrait('silver_tongued') &&
        (this.myMurderCases[c.id] || c.topSuspectId === this.id || listener.getSuspicion(c.id, this.id) >= 0.22)) {
      let fallGuy = null;
      let fallScore = -999;
      for (let i = 0; i < npcs.length; i++) {
        const s = npcs[i];
        if (!s || s.isOffMapOrOut(world) || s === this || s === listener || s.getStage() === 'Child') continue;
        if (s.id === this.partnerId) continue;
        if (world.hasJailAlibiForCase && world.hasJailAlibiForCase(c, s.id)) continue;
        let sc = 0;
        if (s.hasTrait('scapegoat')) sc += 5;
        if (s.calling === 'Drifter' || s.isExiled) sc += 4;
        if (s.hasTrait('recluse') || s.dna.sociability < 0.30) sc += 3;
        sc -= this.getTrust(s.id) * 2;
        if (sc > fallScore) {
          fallScore = sc;
          fallGuy = s;
        }
      }
      if (fallGuy) {
        const unlockedPanic = (isFanaticSpeaker && highVillageAnxiety && isPanicScapegoat(fallGuy) && world.recordPanicPileOn)
          ? world.recordPanicPileOn(c.id, fallGuy.id, this.id, true)
          : false;
        const zealDeflectAnchor = unlockedPanic ? 'zealot_doomsayer_panic' : null;
        listener.addSuspicion(c.id, this.id, -0.26, null);
        listener.addSuspicion(c.id, fallGuy.id, 0.38, zealDeflectAnchor);
        this.addSuspicion(c.id, fallGuy.id, 0.30, zealDeflectAnchor);
        if (!fallGuy.accusedCases[c.id] && fallGuy.id !== c.killerId) {
          fallGuy.accusedCases[c.id] = 1;
          fallGuy.addJournal(world, `Framed by ${this.name} for ${crimeRumoredDesc}`);
          if (Sim.Logger) {
            Sim.Logger.record('RUMOR', `Silver-Tongued ${this.name} deflected blame onto ${fallGuy.name} for ${crimeRumoredDesc}`, {
              caseId: c.id,
              crimeType: c.crimeType || 'murder',
              victim: c.victimName,
              speaker: this.name,
              listener: listener.name,
              suspect: fallGuy.name,
              newSusp: +listener.getSuspicion(c.id, fallGuy.id).toFixed(2),
              hasAnchor: world.hasCaseAnchor(c.id, fallGuy.id),
              reason: 'silver_tongued_deflection'
            }, world);
          }
        }
        if (this.thoughtCooldown <= 0) {
          this.say(`Suspect me?! I saw ${fallGuy.name} skulking near ${arsonTargetShort}!`, 'danger', false, 'Silver-Tongued deflected murder suspicion!');
          this.startConvoLink(listener, 36, 'danger');
        }
        return true;
      }
    }

    // 0b. Inquisitor Debunking: clear false Salem rumors on weapon-mismatched non-bloodied innocents!
    if (this.hasTrait('inquisitor') && c.investigatedBy[this.id]) {
      const lTable = listener.suspicion[c.id];
      if (lTable) {
        for (const sidStr in lTable) {
          const sid = Number(sidStr);
          if (lTable[sidStr] < 0.25) continue;
          const sObj = npcs[sid - 1];
          if (!sObj || !sObj.alive || sObj.bloodiedTimer > 0 || sObj.washedBloodTimer > 0) continue;
          const mismatch = (c.woundType === 'slash' && sObj.tool !== 'stone_axe') ||
                           (c.woundType === 'blunt' && sObj.tool === 'stone_axe');
          if (mismatch && this.getSuspicion(c.id, sid) < 0.15) {
            listener.addSuspicion(c.id, sid, -0.25, null);
            if (this.thoughtCooldown <= 0) {
              this.say(`Hold—the wounds on ${c.victimName} don't match ${sObj.name}'s hands.`, 'eureka', false, 'Inquisitor debunked a false rumor!');
              this.startConvoLink(listener, 34, 'social');
            }
            return true;
          }
        }
      }
    }

    const swayMult = this.hasTrait('silver_tongued') ? 1.8 : 1.0;

    // 1. If speaker already holds forensic or eyewitness suspicion (>= 0.25) on someone, spread that lead!
    let topId = 0;
    let topVal = 0.25;
    const myTable = this.suspicion[c.id];
    if (myTable) {
      for (const idStr in myTable) {
        const sid = Number(idStr);
        const val = myTable[idStr];
        const sObj = npcs[sid - 1];
        if (this.societyId > 0 && this.societyType === 'syndicate' && !this.societyExposed && sObj && sObj.societyId === this.societyId) continue;
        if (world.tickCount < (this._intimidatedUntil || 0) && sObj && sObj.societyId > 0 && sObj.societyId === this._intimidatedBySocietyId) {
          const iSoc = world.getSocietyById ? world.getSocietyById(this._intimidatedBySocietyId) : null;
          if (!iSoc || !iSoc.warrantIssued) continue;
        }
        if (sObj && sObj.alive && sid !== listener.id && val > topVal &&
            !(world.hasJailAlibiForCase && world.hasJailAlibiForCase(c, sid))) {
          topVal = val;
          topId = sid;
        }
      }
    }

    if (topId > 0) {
      const suspect = npcs[topId - 1];
      const isOutcastTarget = suspect.isExiled || suspect.calling === 'Drifter' || suspect.hasTrait('recluse') || suspect.hasTrait('scapegoat');
      const isZealotCrusade = this.hasTrait('zealot') && isOutcastTarget;
      const zealMult = isZealotCrusade ? 2.5 : (this.hasTrait('doomsayer') && highVillageAnxiety && isOutcastTarget ? 1.65 : 1.0);
      const unlockedPanic = (isFanaticSpeaker && highVillageAnxiety && isPanicScapegoat(suspect) && world.recordPanicPileOn)
        ? world.recordPanicPileOn(c.id, topId, this.id, true)
        : false;
      const existingAnchors = world.getCaseAnchors ? world.getCaseAnchors(c.id, topId) : [];
      let physicalAnchor = null;
      for (let ai = 0; ai < existingAnchors.length; ai++) {
        if (existingAnchors[ai] !== 'zealot_doomsayer_panic') {
          physicalAnchor = existingAnchors[ai];
          break;
        }
      }
      // v1.1.1: Relaying physical/eyewitness proof (>=0.48 certainty) transmits hard forensic weight so a Priest's -35% rumor cover cannot bury real blood clues!
      const relayHardProof = Boolean(topVal >= 0.48 && physicalAnchor);
      const anchorToPass = relayHardProof ? physicalAnchor : (unlockedPanic ? 'zealot_doomsayer_panic' : null);
      const baseRelay = relayHardProof ? 0.30 : 0.22;
      listener.addSuspicion(c.id, topId, baseRelay * swayMult * zealMult, anchorToPass);

      // If listener is Vengeful kin of victim and reaches high anchored certainty, lock vendetta!
      if (listener.hasTrait('vengeful') && !listener.vendettaTargetId &&
          world.hasCaseAnchor(c.id, topId) && listener.getSuspicion(c.id, topId) >= 0.78) {
        const vic = npcs[c.victimId - 1];
        if (vic && (listener.isCloseKin(vic) || listener.latePartnerName === c.victimName)) {
          listener.setVendetta(topId);
        }
      }
      if (this.thoughtCooldown <= 0 && Math.random() < 0.45 &&
          (!world.canEmitForensicBark || world.canEmitForensicBark(c, `accuse_${topId}`, 2, 320))) {
        this.say(
          isRacketCase
            ? `Mark my words, ${suspect.name} is running ${c.victimName}'s extortion conspiracy!`
            : (isCultCase
              ? `Mark my words, ${suspect.name} is behind ${c.victimName}'s dark conspiracy!`
              : (isArsonCase ? `Mark my words, ${suspect.name} torched ${arsonTargetShort}!` : `Mark my words, ${suspect.name} killed ${c.victimName}!`)),
          'danger',
          false,
          isRacketCase ? 'Spread racketeering suspicion at the hearth.' : (isCultCase ? 'Spread heresy suspicion at the hearth.' : 'Spread murder suspicion at the hearth.')
        );
        this.startConvoLink(listener, 34, 'danger');
      }
      if (suspect.id !== c.killerId && !suspect.accusedCases[c.id] && listener.getSuspicion(c.id, topId) >= 0.50) {
        suspect.accusedCases[c.id] = 1;
        suspect.addJournal(world, `Whispered about as a suspect for ${crimeRumoredDesc}`);
        if (Sim.Logger) {
          Sim.Logger.record('RUMOR', `${this.name} spread suspicion on ${suspect.name} for ${crimeRumoredDesc}`, {
            caseId: c.id,
            crimeType: c.crimeType || 'murder',
            victim: c.victimName,
            speaker: this.name,
            listener: listener.name,
            suspect: suspect.name,
            newSusp: +listener.getSuspicion(c.id, topId).toFixed(2),
            hasAnchor: world.hasCaseAnchor(c.id, topId),
            anchors: world.getCaseAnchors(c.id, topId)
          }, world);
        }
      }
      return true;
    }

    // 2. Salem Paranoia & False Accusations: Zealots, Doomsayers, Paranoid, Anxious, or Grieving speakers blame outcasts/drifters/hermits/rivals!
    const isParanoid = this.hasTrait('zealot') || this.hasTrait('doomsayer') || this.hasTrait('paranoid') ||
                       this.mood === 'Anxious' || this.mood === 'Grieving' || this.dna.aggression > 0.45 || this.dna.empathy < 0.42;
    if (!isParanoid) return false;

    const victim = npcs[c.victimId - 1];
    let scapegoat = null;
    let reason = '';
    let bestScore = 0.15;

    for (let i = 0; i < npcs.length; i++) {
      const s = npcs[i];
      if (!s || s.isOffMapOrOut(world) || s === this || s === listener || s.getStage() === 'Child') continue;
      if (s.id === this.partnerId) continue;
      if (world.hasJailAlibiForCase && world.hasJailAlibiForCase(c, s.id)) continue;

      let score = 0;
      let rTag = '';
      if (s.hasTrait('scapegoat')) {
        score += 0.52;
        rTag = 'scapegoat';
      }
      if (s.calling === 'Drifter' || s.isExiled) {
        score += 0.48;
        if (!rTag) rTag = 'drifter';
      }
      if (victim && victim.getTrust(s.id) < -0.40) {
        score += 0.55;
        rTag = 'enemy';
      }
      if ((s.hasTrait('recluse') || s.dna.sociability < 0.25) && (Math.abs(s.x - this.x) + Math.abs(s.y - this.y) > 8)) {
        score += 0.48;
        if (!rTag) rTag = 'hermit';
      }
      if (this.getTrust(s.id) < -0.35) {
        score += 0.50;
        if (!rTag) rTag = 'rival';
      }
      if (!isArsonCase && (c.woundType === 'slash' || c.woundType === 'iron_blade' || c.woundType === 'blade') &&
          s.calling === 'Hunter' && s.hasTrait && s.hasTrait('bloodthirsty')) {
        score += 0.36;
        if (!rTag) rTag = 'bloodthirsty_hunter';
      }

      if (score > bestScore) {
        bestScore = score;
        scapegoat = s;
        reason = rTag;
      }
    }

    if (!scapegoat) return false;

    const isOutcastScapegoat = scapegoat.isExiled || scapegoat.calling === 'Drifter' || scapegoat.hasTrait('recluse') || scapegoat.hasTrait('scapegoat');
    const unlockedPanic = (isFanaticSpeaker && highVillageAnxiety && isPanicScapegoat(scapegoat) && world.recordPanicPileOn)
      ? world.recordPanicPileOn(c.id, scapegoat.id, this.id, true)
      : false;
    const zealMult = (this.hasTrait('zealot') && isOutcastScapegoat)
      ? 2.5
      : (this.hasTrait('doomsayer') && highVillageAnxiety && isOutcastScapegoat ? 1.65 : 1.0);
    const rumorAmt = 0.22 * zealMult;
    const panicAnchor = unlockedPanic ? 'zealot_doomsayer_panic' : null;
    this.addSuspicion(c.id, scapegoat.id, rumorAmt, panicAnchor);
    listener.addSuspicion(c.id, scapegoat.id, rumorAmt * swayMult, panicAnchor);

    if (scapegoat.id !== c.killerId && !scapegoat.accusedCases[c.id] && this.getSuspicion(c.id, scapegoat.id) >= 0.45) {
      scapegoat.accusedCases[c.id] = 1;
      scapegoat.addJournal(world, `Falsely accused in rumors for ${crimeRumoredDesc}`);
      if (Sim.Logger) {
        Sim.Logger.record('RUMOR', `${this.name} falsely accused ${scapegoat.name} (${reason}) for ${crimeRumoredDesc}`, {
          caseId: c.id,
          crimeType: c.crimeType || 'murder',
          victim: c.victimName,
          speaker: this.name,
          listener: listener.name,
          suspect: scapegoat.name,
          suspectCalling: scapegoat.calling,
          reason,
          newSusp: +listener.getSuspicion(c.id, scapegoat.id).toFixed(2),
          softCappedAt058: !world.hasCaseAnchor(c.id, scapegoat.id),
          hasAnchor: world.hasCaseAnchor(c.id, scapegoat.id),
          anchors: world.getCaseAnchors(c.id, scapegoat.id)
        }, world);
      }
    }

    if (this.thoughtCooldown <= 0 && Math.random() < 0.55) {
      if (reason === 'hermit' || reason === 'drifter' || reason === 'scapegoat') {
        this.say(`Never trusted ${scapegoat.name} skulking on the fringes...`, 'danger', false, 'Blamed an outcast/hermit in hearth rumors.');
      } else {
        this.say(
          isRacketCase
            ? `I bet ${scapegoat.name} is behind ${c.victimName}'s racketeering!`
            : (isCultCase
              ? `I bet ${scapegoat.name} is mixed up in ${c.victimName}'s heresy!`
              : (isArsonCase ? `I bet ${scapegoat.name} set fire to ${arsonTargetShort}!` : `I bet ${scapegoat.name} murdered ${c.victimName}!`)),
          'danger',
          false,
          'Accused a rival in hearth rumors.'
        );
      }
      this.startConvoLink(listener, 34, 'danger');
    }
    return true;
  },

  tryPeacemakerIntervene(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return false;
    if (this.combatTargetId > 0) return false;
    if (this.onCd(Sim.CD.PEACEMAKER_LOCK, world.tickCount)) return false;
    for (let i = 0; i < npcs.length; i++) {
      const fighter = npcs[i];
      if (!fighter || fighter === this || fighter.id === this.id || fighter.isOffMapOrOut(world) || fighter.isImprisoned || fighter.combatTargetId <= 0) continue;
      if (fighter.onCd(Sim.CD.BRAWL_PACIFIED, world.tickCount)) continue;
      const d = Math.abs(fighter.x - this.x) + Math.abs(fighter.y - this.y);
      const scanRad = this.hasTrait('peacemaker') ? 9 : 6;
      if (d > scanRad) continue;
      const foe = npcs[fighter.combatTargetId - 1];
      if (!foe || foe === this || foe.id === this.id || fighter.id === this.id || foe.isOffMapOrOut(world) || foe.isImprisoned || foe.isCondemned || fighter.isCondemned) continue;
      if (foe.onCd(Sim.CD.BRAWL_PACIFIED, world.tickCount)) continue;
      // Only halt non-lethal brawls or local arguments (never shield a condemned tribunal murderer)
      if (!fighter.isNonLethalBrawl && fighter.getTrust(foe.id) < -0.75) continue;

      if (d > 2) {
        if (!this.moveToward(world, fighter.x, fighter.y)) return false;
        this.action = `Hurrying to stop brawl`;
        return true;
      }

      // v2.2.3: Clear ALL active brawl/combat flags on both fighters and stamp pacification + peacemaker locks
      fighter.combatTargetId = 0;
      fighter.combatTimer = 0;
      fighter.isNonLethalBrawl = false;
      fighter.isTavernBrawl = false;
      fighter._tavernBrawlInstigator = false;
      fighter._lethalFightTargetId = 0;
      fighter.setCd(Sim.CD.BRAWL_PACIFIED, world.tickCount + 180);

      foe.combatTargetId = 0;
      foe.combatTimer = 0;
      foe.isNonLethalBrawl = false;
      foe.isTavernBrawl = false;
      foe._tavernBrawlInstigator = false;
      foe._lethalFightTargetId = 0;
      foe.setCd(Sim.CD.BRAWL_PACIFIED, world.tickCount + 180);

      if (fighter.adjustTrust) fighter.adjustTrust(foe.id, 0.08);
      if (foe.adjustTrust) foe.adjustTrust(fighter.id, 0.08);

      this.setCd(Sim.CD.PEACEMAKER_LOCK, world.tickCount + 120);
      this._brawlsBroken = (this._brawlsBroken || 0) + 1;
      if (this._brawlsBroken >= 5 && !this.hasTrait('peacemaker') && this.getStage() !== 'Child' && this.awakenTraumaTrait) {
        this.awakenTraumaTrait('peacemaker', world, 'Earned a reputation as a peacemaker after breaking up repeated brawls', { triggerType: 'brawls_broken', count: this._brawlsBroken });
      }
      if (Sim.Meta) Sim.Meta.discover('milestone_peacemaker_truce', { world });

      if (Sim.DVR && Sim.DVR.recordVignette) {
        const pmv = Sim.DVR.recordVignette(world, {
          category: 'peacemaker_mediation',
          subtype: 'brawl_breakup',
          subMode: 'brawl_breakup',
          headline: `Brawl Broken Up: ${this.name}`,
          x: fighter.x,
          y: fighter.y,
          actor: this,
          target: fighter,
          actorC: foe,
          verdict: 'TRUCE RESTORED'
        });
        const emitPm = typeof log === 'function' ? log : world.log;
        if (pmv && pmv.id > 0 && emitPm) {
          emitPm(`PEACEMAKER! ${this.name} stepped in to break up ${fighter.name} & ${foe.name}'s brawl!`, 'drama', { pos: [fighter.x, fighter.y], npcId: this.id, vignetteId: pmv.id });
        }
      }
      this.action = 'Broke up village brawl!';
      this._didStationaryWork = true;
      this.say(`Enough! Lower your hands, ${fighter.name} & ${foe.name}!`, 'social', true, 'Peacemaker broke up a fight!');
      this.startConvoLink(fighter, 36, 'social');
      this.moveCooldown = 4;
      return true;
    }
    return false;
  },

  checkDefendAttackedKin(world, npcs, log) {
    if (this.isOffMapOrOut(world)) return false;
    for (let i = 0; i < npcs.length; i++) {
      const attacker = npcs[i];
      if (!attacker || attacker === this || attacker.isOffMapOrOut(world) || attacker.isImprisoned || attacker.combatTargetId <= 0) continue;
      if (!attacker.isCondemned && attacker.isYieldingState && attacker.isYieldingState()) continue;
      const victim = npcs[attacker.combatTargetId - 1];
      if (!victim || victim.isOffMapOrOut(world) || victim.isImprisoned || victim === this || victim.isCondemned) continue;

      const isSwornSpouse = Boolean(victim.id === this.partnerId && this.bondStage === 3 && !this.hasTrait('pacifist') && !this.hasTrait('coward'));
      const isLoved = victim.id === this.partnerId || this.isCloseKin(victim) || this.getTrust(victim.id) >= 0.62;
      const isClanAlly = Boolean(this.isClanmateOf && this.isClanmateOf(victim) && !attacker.isClanmateOf(victim));
      const isVipProtect = Boolean(victim.geniusRole && (this.calling === 'Watchman' || (this.hasTrait('loyal') && this.getTrust(victim.id) >= 0.45)));
      if (!isSwornSpouse && !(this.hasTrait('loyal') && isLoved) && !isClanAlly && !isVipProtect) continue;
      if (Math.abs(victim.x - this.x) + Math.abs(victim.y - this.y) > 12) continue;

      this.combatTargetId = attacker.id;
      this.combatTimer = 30;
      this.isNonLethalBrawl = Boolean(attacker.isNonLethalBrawl && !attacker.isExiled);
      this.say(`Get away from ${victim.name}!!`, 'danger', true, isClanAlly && !isLoved ? 'Rallied to defend a Clanmate!' : 'Loyal villager defended attacked kin!');
      return this.stepCombat(world, npcs, log);
    }
    return false;
  },

  tryAdoptOrphan(world, npcs, log) {
    if (this.isOffMapOrOut(world) || this.homeRoomId <= 0 || this.isExiled || this.isImprisoned) return false;
    for (let i = 0; i < npcs.length; i++) {
      const kid = npcs[i];
      if (!kid || kid.isOffMapOrOut(world) || kid.getStage() !== 'Child') continue;
      if (kid.homeRoomId > 0) {
        let adultInKidHome = false;
        for (let j = 0; j < npcs.length; j++) {
          if (npcs[j] && !npcs[j].isOffMapOrOut(world) && npcs[j].homeRoomId === kid.homeRoomId && npcs[j].getStage() !== 'Child') {
            adultInKidHome = true;
            break;
          }
        }
        if (adultInKidHome) continue;
      }
      // Check if both birth parents are deceased / permanently banished off-map (or child has no parents)
      let hasLivingParent = false;
      if (kid.parentIds) {
        const p0 = kid.parentIds[0] > 0 ? npcs[kid.parentIds[0] - 1] : null;
        const p1 = kid.parentIds[1] > 0 ? npcs[kid.parentIds[1] - 1] : null;
        if ((p0 && !p0.isOffMapOrOut(world)) || (p1 && !p1.isOffMapOrOut(world))) hasLivingParent = true;
      }
      if (hasLivingParent) continue;
      if (Math.abs(kid.x - this.x) + Math.abs(kid.y - this.y) > 26) continue;

      // Adopt orphan into household!
      kid.houseX = this.houseX;
      kid.houseY = this.houseY;
      kid.homeRoomId = this.homeRoomId;
      kid.homeX = this.homeX;
      kid.homeY = this.homeY;
      if (this.clanId > 0 && world.setNpcClan) world.setNpcClan(kid, this.clanId);
      if (!kid.parentIds) kid.parentIds = [this.id, this.partnerId || 0];
      else if (!kid.parentIds.includes(this.id)) kid.parentIds[0] = this.id;
      if (!this.childIds.includes(kid.id)) this.childIds.push(kid.id);
      this.adjustTrust(kid.id, 0.70);
      kid.adjustTrust(this.id, 0.75);

      this.addJournal(world, `Adopted orphaned child ${kid.name}`);
      kid.addJournal(world, `Adopted into ${this.name}'s home`);
      this.action = `Adopted orphan ${kid.name}!`;
      this.say(`You have a warm home with us now, little ${kid.name}.`, 'eureka', true, 'Adopted an orphaned child!');
      if (log) log(`${this.name} (${this.getRoleLabel()}) adopted orphaned child ${kid.name} into their home!`, 'life', { pos: [this.x, this.y], npcId: kid.id });
      this.moveCooldown = 4;
      return true;
    }
    return false;
  },

  // --- v1.2.1: CITIZEN PHYSICAL & PASSING COUNCIL LOBBYING (+ CORRUPT RATION BRIBERY) ---

  pickCouncilLobbyIssueAndOfficial(world, npcs) {
    if (!world || !npcs || !world.council || !world.council.formed) return null;
    if (this.getStage() === 'Child' || this.isExiled || this.isImprisoned || this.isCondemned) return null;
    // v1.2.2: Seated Councilors never lobby fellow Councilors
    if (world.getCouncilTitle && world.getCouncilTitle(this.id)) return null;

    const reeve = world.getCouncilOfficial ? world.getCouncilOfficial('reeve', npcs) : null;
    const warden = world.getCouncilOfficial ? world.getCouncilOfficial('warden', npcs) : null;
    const steward = world.getCouncilOfficial ? world.getCouncilOfficial('steward', npcs) : null;

    const validOfficial = (off) => Boolean(
      off && off !== this && !off.isOffMapOrOut(world) && !off.isImprisoned &&
      !off.isSleeping && off.combatTargetId <= 0 && !off.fleeTarget &&
      (Math.abs(off.x - this.x) + Math.abs(off.y - this.y)) <= 32
    );

    // 1. Imprisoned Inmate Pardon / Harsh Justice Lobbying (v1.2.2: ONLY aimed at compromised Venal / Spineless / Self-Dealing officials!)
    const isBendable = (off) => Boolean(validOfficial(off) && world.isOfficialCompromised && world.isOfficialCompromised(off));
    const inmates = world.getActiveInmates ? world.getActiveInmates(npcs) : [];
    if (inmates.length > 0) {
      const targetOff = isBendable(reeve) ? reeve : (isBendable(warden) ? warden : null);
      if (targetOff) {
        for (let i = 0; i < inmates.length; i++) {
          const inm = inmates[i];
          if (!inm || inm === this) continue;
          const isKinOrFriend = this.isCloseKin(inm) || this.partnerId === inm.id || this.getTrust(inm.id) >= 0.35;
          const merciful = this.hasTrait('peacemaker') || this.hasTrait('caretaker') || this.hasTrait('pacifist');
          const harsh = this.getTrust(inm.id) <= -0.35 || this.hasTrait('zealot') || this.hasTrait('inquisitor') || this.hasTrait('vengeful');
          if (isKinOrFriend || merciful) {
            return {
              official: targetOff,
              domain: 'pardon',
              subjectId: inm.id,
              direction: 1,
              label: `Clemency for ${inm.name}`
            };
          }
          if (harsh) {
            return {
              official: targetOff,
              domain: 'pardon',
              subjectId: inm.id,
              direction: -1,
              label: `Harsh Sentence for ${inm.name}`
            };
          }
        }
      }
    }

    // 2. Active Murder / Arson Tribunal Clemency vs. Execution Lobbying
    if (world.activeCases && world.activeCases.length > 0) {
      const ac = world.activeCases[world.activeCases.length - 1];
      const targetOff = isBendable(warden) ? warden : (isBendable(reeve) ? reeve : null);
      if (ac && !ac.resolved && targetOff) {
        const vic = ac.victimId > 0 ? npcs[ac.victimId - 1] : null;
        const topSus = ac.topSuspectId > 0 ? npcs[ac.topSuspectId - 1] : null;
        const isVictimKin = Boolean(vic && (this.isCloseKin(vic) || this.latePartnerName === ac.victimName));
        const isSuspectKin = Boolean(topSus && (this.isCloseKin(topSus) || this.partnerId === topSus.id));

        if (isSuspectKin || this.hasTrait('peacemaker') || this.hasTrait('pacifist') || this.hasTrait('caretaker')) {
          return {
            official: targetOff,
            domain: 'justice',
            subjectId: ac.id,
            direction: 1,
            label: 'Trial Clemency'
          };
        }
        if (isVictimKin || this.hasTrait('zealot') || this.hasTrait('inquisitor') ||
            this.hasTrait('vengeful') || this.hasTrait('doomsayer')) {
          return {
            official: targetOff,
            domain: 'justice',
            subjectId: ac.id,
            direction: -1,
            label: 'Swift Execution'
          };
        }
      }
    }

    // 3. Cemetery Consecration vs. Homestead Burial Rights
    const cairnIssueOpen = Boolean(world.isCemeteryReferendumOpen ? world.isCemeteryReferendumOpen() : false);
    if (cairnIssueOpen) {
      const targetOff = validOfficial(steward) ? steward : (validOfficial(reeve) ? reeve : null);
      if (targetOff) {
        const rattled = (this._rattledByGravesUntil || 0) > world.tickCount;
        const proCemetery = rattled || this.griefTimer > 0 ||
          this.calling === 'Hearth Priest' || this.calling === 'Mason' || this.calling === 'Healer' ||
          this.hasTrait('zealot') || this.hasTrait('caretaker') || this.hasTrait('master_mason') ||
          this.hasTrait('peacemaker') || this.hasTrait('paranoid') || this.hasTrait('doomsayer') || this.hasTrait('coward');
        const antiCemetery = this.hasTrait('stoic') || this.hasTrait('cold_blooded') ||
          this.hasTrait('slothful') || this.hasTrait('recluse');

        if (proCemetery && !antiCemetery) {
          return {
            official: targetOff,
            domain: 'cemetery',
            subjectId: 0,
            direction: 1,
            label: 'Cemetery Consecration'
          };
        }
        if (antiCemetery) {
          return {
            official: targetOff,
            domain: 'cemetery',
            subjectId: 0,
            direction: -1,
            label: 'Homestead Graves'
          };
        }
      }
    }

    // 3a. v1.5.0 Tavern Charter pre-vote ideological lobbying (until built, passed, or cooled down)
    if (world.isTavernCharterLobbyOpen && world.isTavernCharterLobbyOpen(npcs)) {
      const targetOff = validOfficial(reeve) ? reeve : (validOfficial(steward) ? steward : null);
      if (targetOff) {
        const proTavern = this.hasTrait('glutton') || this.hasTrait('brawler') ||
          this.hasTrait('gossip') || this.hasTrait('peacemaker') ||
          this.calling === 'Provisioner' || this.calling === 'Drifter' ||
          (typeof this.psyche === 'number' && this.psyche < 55);
        const antiTavern = this.hasTrait('ascetic') || this.hasTrait('zealot') ||
          this.hasTrait('hoarder') || this.hasTrait('recluse') || this.hasTrait('stoic');
        if (proTavern && !antiTavern) {
          return {
            official: targetOff,
            domain: 'tavern',
            subjectId: 0,
            direction: 1,
            label: 'Tavern Charter'
          };
        }
        if (antiTavern && !proTavern) {
          return {
            official: targetOff,
            domain: 'tavern',
            subjectId: 0,
            direction: -1,
            label: 'Tavern Charter'
          };
        }
      }
    }

    // 3b. v1.2.2 Legislative Winter Relief petitions to the Steward (or Reeve) when stores run thin in Autumn/Winter
    if (world.season === 'Autumn' || world.season === 'Winter') {
      const targetOff = validOfficial(steward) ? steward : (validOfficial(reeve) ? reeve : null);
      const stores = (world.stats.storedRations || 0) + (world.stats.storedBerries || 0);
      let living = 0;
      for (let i = 0; i < npcs.length; i++) {
        if (npcs[i] && npcs[i].alive && !npcs[i].isOffMap && !npcs[i].isExiled) living++;
      }
      const thin = living > 0 && (stores / living) < 3.0;
      const caresForNeedy = this.hunger < 55 || this.hasTrait('caretaker') || this.hasTrait('peacemaker') ||
        this.calling === 'Healer' || this.calling === 'Hearth Priest' || this.childIds.length > 0;
      if (targetOff && thin && caresForNeedy) {
        return {
          official: targetOff,
          domain: 'relief',
          subjectId: 0,
          direction: 1,
          label: 'Winter Relief'
        };
      }
    }

    // 3c. v2.4.1 Resource Encroachment Demolition Charter lobbying & landowner counter-lobbying/bribery
    if (world.estates && world.estates.length > 0) {
      const targetOff = validOfficial(reeve) ? reeve : (validOfficial(steward) ? steward : null);
      if (targetOff) {
        for (let ei = 0; ei < world.estates.length; ei++) {
          const dEst = world.estates[ei];
          if (!dEst || !dEst.encroachedResource || dEst.condemnedForDemolition || (dEst.encroachmentGrievance || 0) < 6) continue;
          const myEid = (this.homeRoomId > 0 && world.getEstateIdForRoom) ? world.getEstateIdForRoom(this.homeRoomId) : 0;
          if (myEid === dEst.id) {
            return {
              official: targetOff,
              domain: 'demolition',
              subjectId: dEst.id,
              direction: -1,
              label: `${world.getEstateDisplayName ? world.getEstateDisplayName(dEst.id, npcs) : `Estate #${dEst.id}`} Property Rights`
            };
          }
          const isImpacted = this.calling === 'Hunter' || this.calling === 'Grove Tender' ||
            this.geniusRole === 'Alchemist' || this.geniusRole === 'Cultivator' ||
            this.hasTrait('green_thumb') || this.hunger < 55;
          if (isImpacted) {
            return {
              official: targetOff,
              domain: 'demolition',
              subjectId: dEst.id,
              direction: 1,
              label: `Demolition Charter (${world.getEstateDisplayName ? world.getEstateDisplayName(dEst.id, npcs) : `Estate #${dEst.id}`})`
            };
          }
        }
      }
    }

    return null;
  },

  tryLobbyCouncilOfficial(world, npcs, log = null, isFanaticOverride = false) {
    if (!world || !npcs || this.isOffMapOrOut(world) || !world.council || !world.council.formed) return false;
    if (this.getStage() === 'Child' || this.isExiled || this.isImprisoned || this.isCondemned) return false;
    const isNightCurfew = this.getDailyPhase ? (this.getDailyPhase(world) === 'night') : (world.hour >= 22 || world.hour < 6);
    if (isNightCurfew || this.hunger < 45 || this.warmth < 50) {
      this._lobbyTargetId = 0;
      this._lobbyUntil = 0;
      this._lobbyIssue = null;
      this.clearWorkErrand('council_lobby');
      return false;
    }

    const holdingLobbyLock = this._errandDomain === 'council_lobby' && world.tickCount < this._errandUntil && this._lobbyTargetId > 0;
    if (!holdingLobbyLock && world.tickCount < (this._lobbyCooldownUntil || 0)) {
      return false;
    }

    let plan = null;
    if (holdingLobbyLock && this._lobbyIssue) {
      const lockedOff = npcs[this._lobbyTargetId - 1];
      // v1.2.2 + v1.3.2: Prisoner dockets and tabled/resolved cemetery referendums close immediately
      const dock = (this._lobbyIssue.domain === 'pardon' && this._lobbyIssue.subjectId > 0) ? npcs[this._lobbyIssue.subjectId - 1] : null;
      const docketClosed = (this._lobbyIssue.domain === 'pardon' && (!dock || !dock.alive || !dock.isImprisoned)) ||
        (this._lobbyIssue.domain === 'cemetery' && world.isCemeteryReferendumOpen && !world.isCemeteryReferendumOpen()) ||
        (this._lobbyIssue.domain === 'tavern' && world.isTavernCharterLobbyOpen && !world.isTavernCharterLobbyOpen(npcs));
      if (!docketClosed && lockedOff && lockedOff.alive && !lockedOff.isOffMapOrOut(world) && !lockedOff.isImprisoned &&
          lockedOff.combatTargetId <= 0 && !lockedOff.fleeTarget &&
          world.getCouncilTitle && world.getCouncilTitle(lockedOff.id)) {
        plan = {
          official: lockedOff,
          domain: this._lobbyIssue.domain,
          subjectId: this._lobbyIssue.subjectId,
          direction: this._lobbyIssue.direction,
          label: this._lobbyIssue.label
        };
      }
    }
    if (!plan) {
      plan = this.pickCouncilLobbyIssueAndOfficial(world, npcs);
    }
    if (!plan || !plan.official) {
      this._lobbyTargetId = 0;
      this._lobbyIssue = null;
      this.clearWorkErrand('council_lobby');
      return false;
    }

    const official = plan.official;
    const title = (world.getCouncilTitle && world.getCouncilTitle(official.id)) || 'Councilor';
    const titleDisp = Sim.getCouncilTitleDisplayName ? Sim.getCouncilTitleDisplayName(title) : title;
    const d = Math.abs(official.x - this.x) + Math.abs(official.y - this.y);
    const fanaticTag = isFanaticOverride && this.getTier3FanaticTag ? this.getTier3FanaticTag(world, npcs) : '';

    const lobbyCooldownTicks = 3 * ((Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840);
    if (d <= 2) {
      const res = world.applyCitizenLobbySway
        ? world.applyCitizenLobbySway(this, official, plan, npcs, log, false)
        : null;
      this._lobbyCooldownUntil = Math.max(this._lobbyCooldownUntil || 0, world.tickCount + lobbyCooldownTicks);
      this._lobbyTargetId = 0;
      this._lobbyUntil = 0;
      this._lobbyIssue = null;
      this.clearWorkErrand('council_lobby');
      this._didStationaryWork = true;
      this.action = `Lobbying ${titleDisp} ${official.name} on ${plan.label}${fanaticTag ? ` [${fanaticTag}]` : ''}`;

      if (this.thoughtCooldown <= 0) {
        const bribeLine = (res && res.bribed) ? ' Take this gift for your trouble.' : '';
        this.say(`${titleDisp} ${official.name}, hear me on ${plan.label}!${bribeLine}`, 'social', true, 'Lobbied a Village Council official!');
        if (official.say && official.thoughtCooldown <= 0) {
          official.say((res && res.bribed) ? 'A generous token... I hear your plea.' : 'The Council hears your voice.', 'social', false);
        }
        this.startConvoLink(official, 38, (res && res.bribed) ? 'danger' : 'social');
      }
      this.moveCooldown = 4;
      return true;
    }

    if (!this.moveToward(world, official.x, official.y)) {
      this._lobbyCooldownUntil = world.tickCount + 160;
      this._lobbyTargetId = 0;
      this._lobbyIssue = null;
      this.clearWorkErrand('council_lobby');
      return false;
    }

    this._lobbyTargetId = official.id;
    this._lobbyUntil = Math.max(this._lobbyUntil || 0, world.tickCount + 140);
    this._lobbyIssue = {
      domain: plan.domain,
      subjectId: plan.subjectId,
      direction: plan.direction,
      label: plan.label
    };
    this.commitWorkErrand(world, 'council_lobby', 140, plan.domain, official.x, official.y);
    this.action = `Lobbying ${titleDisp} ${official.name} on ${plan.label}${fanaticTag ? ` [${fanaticTag}]` : ''}`;
    return true;
  },

  tryOpportunisticPassingLobby(world, npcs) {
    if (!world || !npcs || !world.council || !world.council.formed) return false;
    const isNightCurfew = this.getDailyPhase ? (this.getDailyPhase(world) === 'night') : (world.hour >= 22 || world.hour < 6);
    if (isNightCurfew || this.hunger < 45 || this.warmth < 50) return false;
    if (world.tickCount < (this._lobbyCooldownUntil || 0)) return false;
    const plan = this.pickCouncilLobbyIssueAndOfficial(world, npcs);
    if (!plan || !plan.official) return false;
    const official = plan.official;
    const d = Math.abs(official.x - this.x) + Math.abs(official.y - this.y);
    if (d > 2) return false;

    const title = (world.getCouncilTitle && world.getCouncilTitle(official.id)) || 'Councilor';
    const titleDisp = Sim.getCouncilTitleDisplayName ? Sim.getCouncilTitleDisplayName(title) : title;
    if (world.applyCitizenLobbySway) {
      world.applyCitizenLobbySway(this, official, plan, npcs, world.log, true);
    }
    const lobbyCooldownTicks = 3 * ((Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840);
    this._lobbyCooldownUntil = Math.max(this._lobbyCooldownUntil || 0, world.tickCount + lobbyCooldownTicks);
    if (this.thoughtCooldown <= 0) {
      this.say(`${titleDisp} ${official.name}—remember ${plan.label}!`, 'social', false, 'Lobbied a Council official in passing.');
      this.startConvoLink(official, 30, 'social');
    }
    return true;
  },

  // --- v1.2.3: PEACEMAKER / HEARTH PRIEST / STEWARD DUSK FEUD MEDIATION ---
  tryMediateNeighborFeud(world, npcs, log = null) {
    if (!world || !npcs || !world.feudPairs || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.isCondemned) return false;
    if (this.getStage() === 'Child' || this.hunger < 45 || this.warmth < 42) return false;

    const cTitle = world.getCouncilTitle ? world.getCouncilTitle(this.id) : '';
    const isSteward = cTitle === 'Steward';
    const isMercifulReeve = cTitle === 'Reeve' && world.council && world.council.regime === 'Merciful Order';
    const hasDiplomatTrait = this.hasTrait('peacemaker') || this.hasTrait('silver_tongued');
    const isEligibleRole = this.calling === 'Hearth Priest' || isSteward || isMercifulReeve;
    const canMediate = this.hasTrait('peacemaker') || (hasDiplomatTrait && isEligibleRole);
    if (!canMediate) return false;

    const holdingMed = this._errandDomain === 'feud_mediation' && world.tickCount < (this._errandUntil || 0);
    if (!holdingMed && world.tickCount < (this._mediateCooldownUntil || 0)) return false;

    const coolDays = Sim.CONFIG.FEUD_COOL_DAYS || 18;
    let targetPair = null;
    let bestScore = -9999;

    for (const key in world.feudPairs) {
      const startDay = world.feudPairs[key];
      const age = world.day - startDay;
      if (age < 1 || age >= coolDays) continue;
      const sep = key.indexOf(':');
      if (sep <= 0) continue;
      const ea = Number(key.slice(0, sep));
      const eb = Number(key.slice(sep + 1));
      const estA = world.getEstateById(ea);
      const estB = world.getEstateById(eb);
      if (!estA || !estB) continue;
      const resA = world.getEstateResidentsInfo(ea, npcs);
      const resB = world.getEstateResidentsInfo(eb, npcs);
      if (!resA || !resB || resA.isAbandoned || resB.isAbandoned) continue;

      const leadA = resA.leadOwnerId > 0 ? npcs[resA.leadOwnerId - 1] : null;
      const leadB = resB.leadOwnerId > 0 ? npcs[resB.leadOwnerId - 1] : null;
      // Cannot casually mediate a sworn blood-murder vendetta
      if (leadA && leadB && (leadA.vendettaTargetId === leadB.id || leadB.vendettaTargetId === leadA.id)) continue;

      const mx = Math.round(((estA.minX + estA.maxX) * 0.5 + (estB.minX + estB.maxX) * 0.5) * 0.5);
      const my = Math.round(((estA.minY + estA.maxY) * 0.5 + (estB.minY + estB.maxY) * 0.5) * 0.5);
      const tx = (leadA && leadA.alive && !leadA.isOffMap) ? leadA.x : mx;
      const ty = (leadA && leadA.alive && !leadA.isOffMap) ? leadA.y : my;
      const d = Math.abs(tx - this.x) + Math.abs(ty - this.y);
      if (d > 38) continue;
      const sameClanBonus = (leadA && leadB && leadA.isSameClanFaction && leadA.isSameClanFaction(world, leadB)) ? 12 : 0;
      const sc = 40 + sameClanBonus + age * 2 - d;
      if (sc > bestScore) {
        bestScore = sc;
        targetPair = { key, ea, eb, tx, ty, leadA, leadB };
      }
    }

    if (!targetPair) {
      if (holdingMed) this.clearWorkErrand('feud_mediation');
      return false;
    }

    const d = Math.abs(targetPair.tx - this.x) + Math.abs(targetPair.ty - this.y);
    if (d <= 3) {
      world.coolEstateFeudPair(targetPair.ea, targetPair.eb, 'mediated', this, npcs, log);
      this.clearWorkErrand('feud_mediation');
      this._mediateCooldownUntil = world.tickCount + (Sim.CONFIG.TICKS_PER_DAY || 840);
      this._brawlsBroken = (this._brawlsBroken || 0) + 1;
      if (this._brawlsBroken >= 5 && !this.hasTrait('peacemaker') && this.getStage() !== 'Child' && this.awakenTraumaTrait) {
        this.awakenTraumaTrait('peacemaker', world, 'Earned a reputation as a peacemaker after mediating feuds', { triggerType: 'feud_mediated', count: this._brawlsBroken });
      }
      this.action = 'Mediated neighbor turf feud!';
      this._didStationaryWork = true;
      this.say('Enough bitter feuding—shake hands across the boundary line!', 'social', true, 'Mediated a neighbor turf feud!');
      if (targetPair.leadA) this.startConvoLink(targetPair.leadA, 38, 'social');
      this.moveCooldown = 5;
      return true;
    }

    if (this.moveToward(world, targetPair.tx, targetPair.ty)) {
      this.commitWorkErrand(world, 'feud_mediation', 110, targetPair.key, targetPair.tx, targetPair.ty);
      this.action = 'Mediating neighbor turf feud';
      return true;
    }
    this.clearWorkErrand('feud_mediation');
    this._mediateCooldownUntil = world.tickCount + 220;
    return false;
  },

  // --- v1.5.1: LIVELY EVENING TAVERN PATRONAGE (17:30-23:00), DRY-HEARTH FELLOWSHIP & TABLE SOCIALIZING ---

  stepTavernPatronage(world, npcs, log) {
    if (this.isOffMapOrOut(world) || !world || !world.tavern || world.tavernEstateId <= 0) return false;
    if (this.isExiled || this.isCondemned || this.isImprisoned || this.getStage() === 'Child') return false;
    if (this.calling === 'Tavernkeep' || this.combatTargetId > 0) return false;
    if (this.isHarvestHaulLocked && this.isHarvestHaulLocked(world)) return false;
    if (!this.hasTrait('bloodthirsty') && world.estateHasBloodiedCorpse && world.estateHasBloodiedCorpse(world.tavernEstateId)) {
      if (this.clearActivityLock) this.clearActivityLock('tavern');
      else this._tavernVisitUntil = 0;
      return false;
    }
    const tavernRoundActive = Boolean(world.playerDecrees && world.tickCount < (world.playerDecrees.tavernRoundUntil || 0));
    const tavernOpenHour = this.hasTrait('night_owl')
      ? (world.hour >= 17.5 || world.hour < 2.0)
      : (world.hour >= 17.5 && world.hour < 23.0);
    if (!tavernRoundActive && !tavernOpenHour) {
      if (this._actLockDomain === 'tavern' && this.clearActivityLock) this.clearActivityLock('tavern');
      return false;
    }
    if (this.situation && this.situation.dangerNearby) return false;

    const tv = world.tavern;
    const hasAle = (world.tavernAle || 0) > 0;
    const inside = world.isInsideTavern ? world.isInsideTavern(this.x, this.y) : false;
    const committedVisit = (this._actLockDomain === 'tavern' && world.tickCount < this._actLockUntil) ||
      world.tickCount < (this._tavernVisitUntil || 0);

    // Unified hysteresis band: require 40 hunger / 38 warmth to initiate a new evening visit,
    // but hold an active approach or indoor visit down to 32 hunger / 26 warmth (the Mead Hall is heated!)
    const entryHungerFloor = this.getMealBreakFloor ? this.getMealBreakFloor(world, npcs, 'evening_leisure') : 40;
    const minHunger = (inside || committedVisit) ? 32 : entryHungerFloor;
    const minWarmth = (inside || committedVisit) ? 26 : 38;
    if (this.hunger < minHunger || this.warmth < minWarmth) {
      if (committedVisit) {
        if (this.clearActivityLock) this.clearActivityLock('tavern');
        else this._tavernVisitUntil = 0;
      }
      return false;
    }
    if (!inside && !committedVisit && !tavernRoundActive &&
        this._eveningDestKind === 'home_hearth' && world.tickCount < (this._eveningDestUntil || 0)) {
      return false;
    }
    if (!inside && !committedVisit && world.tickCount < (this._tavernCooldownUntil || 0)) return false;
    const curPatrons = world.countTavernPatrons ? world.countTavernPatrons(npcs) : 0;

    if (!inside && !committedVisit) {
      if (this.hasTrait('recluse') && curPatrons >= 2) {
        this._tavernCooldownUntil = world.tickCount + 90;
        return false;
      }
      const cap = hasAle ? 10 : 4;
      if (curPatrons >= cap) {
        this._tavernCooldownUntil = world.tickCount + 85;
        return false;
      }
      let score = hasAle ? (curPatrons < 5 ? 0.48 : 0.30) : (curPatrons < 2 ? 0.36 : 0.22);
      if ((this.psyche !== undefined ? this.psyche : 75) < 65) score += 0.35;
      if (this.warmth < 65) score += 0.25;
      if (this.hasTrait('brawler')) score += 0.40;
      if (this.hasTrait('glutton')) score += 0.38;
      if (this.hasTrait('gossip')) score += 0.35;
      if (this.hasTrait('homewrecker')) score += 0.30;
      if (this.calling === 'Drifter') score += 0.32;
      if (this.geniusRole === 'Sleuth' && (!this.isBornCorruptGenius || !this.isBornCorruptGenius())) score += 0.45;
      if (this.clanId > 0) score += 0.14;
      if (this.hasTrait('ascetic') || this.hasTrait('recluse')) score -= 0.72;
      if (this.calling === 'Watchman' && (world.activeCases && world.activeCases.length > 0)) score -= 0.35;
      if (score <= 0.05 || Math.random() > Math.min(0.92, score)) {
        this._tavernCooldownUntil = world.tickCount + 75;
        return false;
      }
      if (this.setActivityLock) {
        this.setActivityLock('tavern', world.tickCount + 140, tv.doorX, tv.doorY, 'tavern');
      } else {
        this._tavernVisitUntil = world.tickCount + 140;
      }
    }

    if (!inside) {
      const spots = world.getTavernSeatSpots ? world.getTavernSeatSpots() : null;
      let destX = tv.doorX;
      let destY = tv.doorY;
      if (spots && spots.length > 0) {
        const pick = spots[this.id % spots.length];
        destX = pick[0];
        destY = pick[1];
      }
      if (this.moveToward(world, destX, destY)) {
        if (this.setActivityLock && world.tickCount >= (this._actLockUntil || 0)) {
          this.setActivityLock('tavern', Math.max(this._tavernVisitUntil || 0, world.tickCount + 95), destX, destY, 'tavern');
        }
        this._eveningDestKind = 'mead_hall';
        this._eveningDestUntil = Math.max(this._eveningDestUntil || 0, world.tickCount + 80);
        this._activeIntentTag = 'tavern';
        this.action = 'Heading to the Tavern';
        return true;
      }
      if (this.clearActivityLock) this.clearActivityLock('tavern');
      else this._tavernVisitUntil = 0;
      const failBudget = this._lastFailReason === 'budget_exceeded' ||
        Boolean(world._lastPathFail && world._lastPathFail.npcId === this.id && world._lastPathFail.failReason === 'budget_exceeded');
      if (failBudget) {
        this._tavernCooldownUntil = world.tickCount + 200;
        this._eveningDestKind = 'home_hearth';
        this._eveningDestUntil = Math.max(this._eveningDestUntil || 0, world.tickCount + 140);
      } else {
        this._tavernCooldownUntil = world.tickCount + 100;
      }
      return false;
    }

    // Inside the Tavern: extend brief stay window if newly arrived, drink mug if thirsty & ale available
    this._eveningDestKind = 'mead_hall';
    this._eveningDestUntil = Math.max(this._eveningDestUntil || 0, world.tickCount + 80);
    if (this.warmth <= 35) this.warmingUpIndoors = true;
    else if (this.warmth >= 65) this.warmingUpIndoors = false;
    if (world.tickCount >= (this._tavernVisitUntil || 0)) {
      if (this.setActivityLock) {
        this.setActivityLock('tavern', world.tickCount + 85, this.x, this.y, 'tavern');
      } else {
        this._tavernVisitUntil = world.tickCount + 85;
      }
    }

    if (hasAle && (this.intoxication || 0) < 0.85 &&
        (world.tickCount - (this._lastTavernDrinkTick || -9999)) >= 90) {
      world.tavernAle = Math.max(0, world.tavernAle - 1);
      if (world.stats) {
        world.stats.tavernAle = world.tavernAle;
        world.stats.tavernMugsServed = (world.stats.tavernMugsServed || 0) + 1;
      }
      this._lastTavernDrinkTick = world.tickCount;
      this._lastAleDrinkTick = world.tickCount;
      this.intoxication = Math.min(1.0, (this.intoxication || 0) + 0.30);
      if (this.adjustPsyche) this.adjustPsyche(14, 'social');
      if (this.adjustFun) this.adjustFun(14);
      if (world.awardCivicMarks && world.stats && (world.stats.tavernMugsServed % 2 === 1)) {
        world.awardCivicMarks(1, 'ale_round', true);
      }
      this.warmth = Math.min(100, this.warmth + 14);

      if (npcs) {
        for (let i = 0; i < npcs.length; i++) {
          const m = npcs[i];
          if (!m || m === this || m.isOffMapOrOut(world) || !world.isInsideTavern(m.x, m.y)) continue;
          this.adjustTrust(m.id, 0.04);
          m.adjustTrust(this.id, 0.04);
        }
      }

      this.action = 'Drinking mead at the Tavern';
      this._didStationaryWork = true;
      if (this.thoughtCooldown <= 0 && Math.random() < 0.45) {
        if ((world.tavernLemonade || 0) > 0 && this.specialGuestId !== 'cub_stoves' && Math.random() < 0.30) {
          world.tavernLemonade = Math.max(0, world.tavernLemonade - 1);
          this.say('Wait... why is this mead yellow and tangy?!', 'thought', false);
        } else {
          this.say(Sim.pickBark(SOCIAL_BARKS_TAVERN_DRINK, this, world, 31), 'social', false);
        }
      }
      this.moveCooldown = 6;
      return true;
    }

    // Dry-hearth fellowship when kegs are empty (warm up & chat by the Tavern hearth for +5 Psyche!)
    if (!hasAle && (world.tickCount - (this._lastTavernHearthChatTick || -9999)) >= 95) {
      this._lastTavernHearthChatTick = world.tickCount;
      if (this.adjustPsyche) this.adjustPsyche(5, 'social');
      this.warmth = Math.min(100, this.warmth + 12);
      if (npcs) {
        for (let i = 0; i < npcs.length; i++) {
          const m = npcs[i];
          if (!m || m === this || m.isOffMapOrOut(world) || !world.isInsideTavern(m.x, m.y)) continue;
          this.adjustTrust(m.id, 0.03);
          m.adjustTrust(this.id, 0.03);
        }
      }
      this.action = 'Warming up by Tavern hearth';
      this._didStationaryWork = true;
      if (this.thoughtCooldown <= 0 && Math.random() < 0.35) {
        this.say(Sim.pickBark(SOCIAL_BARKS_TAVERN_DRY, this, world, 37), 'social', false);
      }
      this.moveCooldown = 6;
      return true;
    }

    // Loose-lips brawl check once tipsy (>= 0.28 intoxication — 1 mug!)
    if ((this.intoxication || 0) >= 0.28 && this.tryTriggerTavernBrawl && this.tryTriggerTavernBrawl(world, npcs, log)) {
      return true;
    }

    if (this.geniusRole === 'Sleuth' && (!this.isBornCorruptGenius || !this.isBornCorruptGenius()) &&
        this.stepSleuthCrimeAndProfiling && this.stepSleuthCrimeAndProfiling(world, npcs, log, true)) {
      return true;
    }

    if (!this.onCd(Sim.CD.FUN_PROP, world.tickCount) &&
        ((world._bardStages && world._bardStages.length > 0) || (world._diceTables && world._diceTables.length > 0)) &&
        this.stepEntertainmentPropVisit && this.stepEntertainmentPropVisit(world, npcs, log, true)) {
      return true;
    }

    this.gossipNearFire(npcs, log);
    this.action = !hasAle
      ? 'Warming up by Tavern hearth'
      : ((this.intoxication || 0) >= 0.30 ? 'Sharing stories over mead' : 'Socializing at the Tavern');
    this._didStationaryWork = true;
    this.moveCooldown = 6;
    return true;
  },

  // v1.9.0a / v1.9.0b: Validated public-only staggered waypoint circulation for Commonfolk with opportunistic hunting & wood locks
  pickCommonfolkRoamWaypoint(world, npcs) {
    if (!world) return false;
    const T = Sim.CONFIG.TILES;
    const W = world.w, H = world.h;
    const epoch = Math.floor(world.tickCount / 220);
    const sector = (this.id + epoch + (this._roamRepicks || 0)) % 6;
    const hasBridge = world.hasAnyRiverBridge ? world.hasAnyRiverBridge() : true;
    const D4 = Sim.NPCHelpers.DIRS_4;

    const isPublicWalkableTile = (tx, ty) => {
      if (!world.inBounds(tx, ty)) return false;
      const t = world.grid[ty][tx];
      if (!t || t.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(tx, ty))) return false;
      if (t.isIndoors || !t.type || !(world.isTileWalkable ? world.isTileWalkable(t) : t.type.walkable) || t.type.isDoor || t.onFire) return false;
      const idx = ty * W + tx;
      if (world.roomGrid && world.roomGrid[idx] > 0) return false;
      const sEid = world.structureEstateGrid ? world.structureEstateGrid[idx] : 0;
      const lEid = world.lotEstateGrid ? world.lotEstateGrid[idx] : 0;
      const eid = sEid > 0 ? sEid : lEid;
      if (eid > 0) {
        const est = world._estateById ? world._estateById[eid] : (world.getEstateById ? world.getEstateById(eid) : null);
        // Only allow civic Tavern / Boarding Hall yards — NEVER private residential estateGrid yards!
        if (!est || (!est.isTavern && !est.isBoardingHall)) return false;
      }
      if (world._commonfolkPrivateGrid && world._commonfolkPrivateGrid[idx] !== 0) return false;
      return true;
    };

    const isValidWp = (wx, wy) => {
      if (!isPublicWalkableTile(wx, wy)) return false;
      if (!hasBridge && world.isSameRiverBank && !world.isSameRiverBank(this.x, this.y, wx, wy)) return false;
      // Require at least 2 open public orthogonal neighbors so waypoint is never tucked behind a private yard pocket
      let openNeighbors = 0;
      for (let d = 0; d < 4; d++) {
        if (isPublicWalkableTile(wx + D4[d][0], wy + D4[d][1])) openNeighbors++;
      }
      if (openNeighbors < 2) return false;
      const md = Math.abs(wx - this.x) + Math.abs(wy - this.y);
      if (md <= 2) return false;
      if (this._findNextStepBFSPass && this._findNextStepBFSPass(world, wx, wy, Math.min(26, Math.max(14, md + 6)), false, 360, false) === null) {
        return false;
      }
      return true;
    };

    let wx = -1, wy = -1;
    const hubX = (world.boardingHalls && world.boardingHalls[0]) ? world.boardingHalls[0].doorX : (W >> 1);
    const hubY = (world.boardingHalls && world.boardingHalls[0]) ? world.boardingHalls[0].doorY : (H >> 1);
    const baseAngle = ((this.id * 137 + epoch * 53 + (this._roamRepicks || 0) * 67) % 360) * (Math.PI / 180);

    if (sector === 0 && world.roadGrid) {
      for (let k = 0; k < 14; k++) {
        const ang = baseAngle + k * 0.45;
        const dist = 8 + ((this.id * 7 + k * 5) % 14);
        const cx = Math.max(2, Math.min(W - 3, Math.round(hubX + Math.cos(ang) * dist)));
        const cy = Math.max(2, Math.min(H - 3, Math.round(hubY + Math.sin(ang) * dist)));
        if (world.roadGrid[cy * W + cx] > 0 && isValidWp(cx, cy)) { wx = cx; wy = cy; break; }
      }
    } else if (sector === 1) {
      if (world.riverY) {
        for (let k = 0; k < 10; k++) {
          const rx = Math.max(4, Math.min(W - 5, hubX + ((this.id * 11 + epoch * 7 + k * 5) % 36) - 18));
          const rVal = world.riverY[rx];
          if (rVal > 2) {
            const sign = this.y < rVal ? -3 : 3;
            const ry = rVal + sign;
            if (isValidWp(rx, ry)) { wx = rx; wy = ry; break; }
          }
        }
      }
      if (wx < 0) {
        const ay = world.spawnAnchorY !== undefined ? world.spawnAnchorY : (H >> 1);
        for (let k = 0; k < 10; k++) {
          const ang = baseAngle + k * 0.62;
          const cx = Math.max(4, Math.min(W - 5, Math.round(hubX + Math.cos(ang) * (8 + (k % 8)))));
          const cy = Math.max(4, Math.min(H - 5, Math.round(ay + Math.sin(ang) * (8 + (k % 6)))));
          if (world.isNearWater && world.isNearWater(cx, cy, 4) && isValidWp(cx, cy)) { wx = cx; wy = cy; break; }
        }
      }
    } else if (sector === 2 || sector === 3) {
      const wantType = sector === 2 ? T.BERRY_BUSH : T.TREE;
      for (let k = 0; k < 18; k++) {
        const ang = baseAngle + k * 0.35;
        const dist = 10 + ((this.id * 9 + k * 4) % 12);
        const cx = Math.max(3, Math.min(W - 4, Math.round(hubX + Math.cos(ang) * dist)));
        const cy = Math.max(3, Math.min(H - 4, Math.round(hubY + Math.sin(ang) * dist)));
        if (world.grid[cy][cx].type === wantType && (wantType !== T.BERRY_BUSH || world.grid[cy][cx].berries > 0)) {
          const sx = cx + ((k & 1) ? 1 : -1);
          if (isValidWp(sx, cy)) { wx = sx; wy = cy; break; }
        }
      }
    } else if (sector === 4) {
      if (npcs && world.hour >= 16.5 && world.hour < 21.5) {
        for (let pi = 0; pi < npcs.length; pi++) {
          const pr = npcs[pi];
          if (pr && pr.alive && !pr.isOffMap && pr.calling === 'Hearth Priest' && pr.action === 'Leading hearth gathering') {
            if (isValidWp(pr.x, pr.y)) { wx = pr.x; wy = pr.y; break; }
          }
        }
      }
      if (wx < 0 && world.tavern && world.tavern.stoopX >= 0 && isValidWp(world.tavern.stoopX, world.tavern.stoopY)) {
        wx = world.tavern.stoopX;
        wy = world.tavern.stoopY;
      }
    }

    if (wx < 0) {
      for (let k = 0; k < 16; k++) {
        const ang = baseAngle + k * 0.39;
        const dist = 8 + ((this.id * 5 + k * 3) % 13);
        const cx = Math.max(3, Math.min(W - 4, Math.round(hubX + Math.cos(ang) * dist)));
        const cy = Math.max(3, Math.min(H - 4, Math.round(hubY + Math.sin(ang) * dist)));
        if (isValidWp(cx, cy)) { wx = cx; wy = cy; break; }
      }
    }
    if (wx < 0) return false;
    this._roamX = wx;
    this._roamY = wy;
    this._roamBestDist = Math.abs(wx - this.x) + Math.abs(wy - this.y);
    this._roamStallTicks = 0;
    this._roamUntil = world.tickCount + 160 + (this.id % 5) * 20;
    return true;
  },

  countActiveMarketBrowsers(world, npcs, excludeId = 0) {
    if (!world || !npcs) return 0;
    const now = world.tickCount || 0;
    let count = 0;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (!o || !o.alive || o.id === excludeId || (o.isOffMapOrOut && o.isOffMapOrOut(world))) continue;
      const tc = o.getActiveTaskCommit ? o.getActiveTaskCommit(world) : '';
      if (tc === 'browse_merchant' || tc === 'market_browse' || now < (o._marketDwellUntil || 0)) {
        count++;
      }
    }
    return count;
  },

  // v2.8.14: Active Traveling Merchant Visit — Plaza Market Call, 4-shopper cap, 15-25 tick dwell, impulse buys, barter & barks
  stepMarketDayVisit(world, npcs, log = null) {
    const md = world && world.marketDay;
    if (!md || !md.active || md.phase !== 'open') return false;
    const now = world.tickCount || 0;
    const blocked = this.isExiled || this.isImprisoned || this.inPillory || this.isCondemned || this.isSleeping ||
      this.hunger < 42 || this.warmth < 42 || this.hp < 55 ||
      (this.combatTargetId || 0) > 0 || Boolean(this.fleeTarget) ||
      Boolean(this.homeProject) || Boolean(this.bridgeTarget) ||
      (this.detainedById || 0) > 0 || (this.escortPrisonerId || 0) > 0 || Boolean(this._carryingCorpse) ||
      Boolean(this.hasActiveWorkErrand && this.hasActiveWorkErrand(world));
    if (blocked) {
      this._marketDwellUntil = 0;
      this._marketTradeDone = false;
      if (this.clearTaskCommit) {
        this.clearTaskCommit('browse_merchant');
        this.clearTaskCommit('market_browse');
      }
      return false;
    }

    const cheb = Math.max(Math.abs(md.stallX - this.x), Math.abs(md.stallY - this.y));
    const tc = this.getActiveTaskCommit ? this.getActiveTaskCommit(world) : '';
    const isDwelling = now < (this._marketDwellUntil || 0);
    const hasCommit = tc === 'browse_merchant' || tc === 'market_browse' || isDwelling;

    if (!hasCommit) {
      if (this.onCd && this.onCd(Sim.CD.MARKET_VISIT, now)) return false;
      if (this.countActiveMarketBrowsers(world, npcs, this.id) >= 4) return false;
      const noticeRad = 48;
      if (cheb > noticeRad) return false;
    }

    if (cheb <= 2) {
      // Finished dwelling — clear commit & stamp visit cooldown BEFORE starting a new dwell
      if ((this._marketDwellUntil || 0) > 0 && now >= this._marketDwellUntil) {
        this._marketDwellUntil = 0;
        this._marketTradeDone = false;
        if (this.clearTaskCommit) {
          this.clearTaskCommit('browse_merchant');
          this.clearTaskCommit('market_browse');
        }
        if (this.setCd) this.setCd(Sim.CD.MARKET_VISIT, now + 260);
        return false;
      }

      // Begin deterministic 15-25 tick stall dwell on arrival
      if (!isDwelling) {
        const dSeed = (((now * 17) + (this.id * 13) + ((md.peddlerSeed || md.visitCount || 1) | 0)) >>> 0);
        const dwellTicks = 15 + (dSeed % 11);
        this._marketDwellUntil = now + dwellTicks;
        this._marketTradeDone = false;
        md.visitorsCount = (md.visitorsCount || 0) + 1;
        if (this.commitTaskHysteresis) {
          this.commitTaskHysteresis(world, 'browse_merchant', dwellTicks + 4, `Browsing ${md.peddlerName}'s stall`);
        }
      }

      // Resolve trade & barks mid-dwell (zero extra Math.random())
      const rem = (this._marketDwellUntil || 0) - now;
      if (rem <= 10 && !this._marketTradeDone) {
        this._marketTradeDone = true;
        if (this.tryMarketFencingOrTheft && this.tryMarketFencingOrTheft(world, npcs, log)) {
          if (this.clampInventory) this.clampInventory();
        } else {
          const res = world.resolveMerchantStallInteraction
            ? world.resolveMerchantStallInteraction(this, npcs, log)
            : { outcome: 'window', item: '', coinDelta: 0, psycheGain: 0 };
          const bIdx = ((((now) + (this.id * 31) + ((md.peddlerSeed || 1) | 0)) >>> 0));
          if (res.outcome === 'buy') {
            const barks = ['Ooh, imported spices!', 'Worth every coin.', 'Finally, something nice.'];
            this.say(barks[bIdx % barks.length], 'social', false);
            this.action = `Bought ${res.item} at ${md.peddlerName}'s stall`;
          } else if (res.outcome === 'barter') {
            const barks = ['Trade you these for a few coins?', 'Fair swap.'];
            this.say(barks[bIdx % barks.length], 'social', false);
            this.action = `Bartered ${res.item} with ${md.peddlerName}`;
          } else {
            const barks = ['Bit steep for my purse...', 'Just looking, thanks.', 'Maybe next season.'];
            this.say(barks[bIdx % barks.length], 'thought', false);
            this.action = `Window-shopping at ${md.peddlerName}'s stall`;
          }
          if (this.trySocialConversation) this.trySocialConversation(world, npcs);
          if (this.clampInventory) this.clampInventory();
        }
      }

      if (now < (this._marketDwellUntil || 0)) {
        if (!this.action || !/stall|Bartered|Bought|Window-shopping/i.test(this.action)) {
          this.action = `Browsing ${md.peddlerName}'s stall`;
        }
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }

      // Finished dwelling — clear commit & stamp visit cooldown
      this._marketDwellUntil = 0;
      this._marketTradeDone = false;
      if (this.clearTaskCommit) {
        this.clearTaskCommit('browse_merchant');
        this.clearTaskCommit('market_browse');
      }
      if (this.setCd) this.setCd(Sim.CD.MARKET_VISIT, now + 260);
      return false;
    }

    // Approach a spread passable standing tile 1-2 tiles from the merchant stall
    let standX = -1;
    let standY = -1;
    let bestD = Infinity;
    const rot = (this.id || 0) & 7;
    for (let i = 0; i < 8; i++) {
      const dir = DIRS_8[(i + rot) & 7];
      const nx = md.stallX + dir[0];
      const ny = md.stallY + dir[1];
      if (!world.inBounds(nx, ny)) continue;
      const nt = world.grid[ny][nx];
      if (!nt || nt.onFire || !this.isPassableForPath(nt)) continue;
      const d = Math.abs(nx - this.x) + Math.abs(ny - this.y);
      if (d < bestD) { bestD = d; standX = nx; standY = ny; }
    }
    if (standX >= 0 && this.moveToward(world, standX, standY)) {
      const lbl = `Heading to ${md.peddlerName}'s stall`;
      if (this.commitTaskHysteresis) this.commitTaskHysteresis(world, 'browse_merchant', 55, lbl);
      this.action = lbl;
      return true;
    }
    if (this.setCd) this.setCd(Sim.CD.MARKET_VISIT, now + 90);
    return false;
  },

  stepCommonfolkAmbientRoam(world, npcs, log) {
    if (!world || !this.isCommonfolk || this.isExiled || this.isImprisoned) return false;
    // Never preempt an active committed firewood or wild-game hunt errand!
    if ((this._actLockDomain === 'curing_wood' || this._actLockDomain === 'wild_hunt') &&
        world.tickCount < (this._actLockUntil || 0)) {
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const personalFood = Sim.NPCHelpers.countEdibleFood(this.inventory);

    // 0. Process or deposit any hunted game/hides or active Apothecary herb delivery before strolling!
    if (this._actLockDomain === 'herb_delivery' && world.tickCount < (this._actLockUntil || 0) &&
        (this.inventory.herbs || 0) > 0 && this.tryForageAndDeliverHerbsForApothecary &&
        this.tryForageAndDeliverHerbsForApothecary(world, npcs, log, 12)) {
      return true;
    }
    if (((this.inventory.rawMeat || 0) > 0 || (this.inventory.rawHide || 0) > 0) &&
        this.tryProcessRawGame && this.tryProcessRawGame(world, log)) {
      return true;
    }
    if (((this.inventory.smokedMeat || 0) > 0 || (this.inventory.curedLeather || 0) > 0) &&
        this.tryDepositCultivatorHarvest && this.tryDepositCultivatorHarvest(world)) {
      return true;
    }

    // 1. Opportunistic drop-off at nearby outdoor Drying Rack or communal store (<= 8 tiles)
    if ((this.inventory.berries || 0) >= 3 || (this.inventory.wood || 0) >= 4) {
      const stores = world._storageTiles || [];
      for (let i = 0; i < stores.length; i++) {
        const sx = stores[i].x, sy = stores[i].y;
        const d = Math.abs(sx - this.x) + Math.abs(sy - this.y);
        if (d > 8 || !world.inBounds(sx, sy)) continue;
        const stTile = world.grid[sy][sx];
        if (!stTile || !stTile.storage || stTile.onFire || stTile.frontierLocked || (world.isTileUnlocked && !world.isTileUnlocked(sx, sy))) continue;
        if (stTile.type === T.DRYING_RACK && !stTile.isIndoors && (this.inventory.berries || 0) >= 3) {
          const space = Math.max(0, (T.DRYING_RACK.cap || 16) - world.getStorageUsed(stTile.storage));
          if (space > 0) {
            if (d <= 1) {
              const give = Math.min(space, this.inventory.berries - 1);
              stTile.storage.berries = (stTile.storage.berries || 0) + give;
              stTile.storage.lastCheckedTick = world.tickCount;
              this.inventory.berries -= give;
              this.action = 'Hanging berries to dry';
              this._didStationaryWork = true;
              this.moveCooldown = 3;
              return true;
            }
            if (this.moveAdjacentTo(world, sx, sy)) {
              this.action = 'Taking berries to drying rack';
              return true;
            }
          }
        } else if ((stTile.type === T.WOOD_CRATE || stTile.type === T.STONE_GRANARY) &&
                   this.isFriendlyStorage && this.isFriendlyStorage(world, stTile, sx, sy) &&
                   (this.inventory.wood || 0) >= 4 && stTile.storage.wood < 14) {
          const space = Math.min(14 - stTile.storage.wood, (stTile.type.cap || 30) - world.getStorageUsed(stTile.storage));
          if (space > 0) {
            if (d <= 1) {
              const give = Math.min(space, this.inventory.wood - 2);
              stTile.storage.wood += give;
              this.inventory.wood -= give;
              this.action = 'Stacking winter firewood';
              this._didStationaryWork = true;
              this.moveCooldown = 3;
              return true;
            }
            if (this.moveAdjacentTo(world, sx, sy)) {
              this.action = 'Hauling logs to woodpile';
              return true;
            }
          }
        }
      }
    }

    // 1b. v2.0.3b: Legal wildlife hunting & fishing are strictly restricted to Hunters (Commonfolk do not legally hunt).

    // 1c. Opportunistically forage/deliver herbs to village Apothecary when stored herbs run low!
    if (world.hour >= 6.0 && world.hour < 18.0 &&
        this.tryForageAndDeliverHerbsForApothecary &&
        this.tryForageAndDeliverHerbsForApothecary(world, npcs, log, 12)) {
      return true;
    }

    // 1c2. v2.1.2 Off-duty Commonfolk swing by occupied Oak Pillory to jeer & toss tomatoes
    if (!this.isExiled && !this.isImprisoned && !this.inPillory &&
        this.tryThrowTomatoAtPillory && this.tryThrowTomatoAtPillory(world, npcs, log)) {
      return true;
    }

    // 1c3. v2.6.0 Market Day browsing & barter for off-duty Commonfolk
    if (!this.isExiled && !this.isImprisoned && !this.inPillory &&
        world.marketDay && world.marketDay.active && world.marketDay.phase === 'open' &&
        this.stepMarketDayVisit && this.stepMarketDayVisit(world, npcs, log)) {
      return true;
    }

    // 1d. v2.1.1 [festive] Commonfolk decorate the town for each season & pack away outdated holiday props!
    if (this.stepFestiveDecorating && this.stepFestiveDecorating(world, npcs, log)) {
      return true;
    }

    // 2. Opportunistic proximity berry harvest (<= 7 tiles from current path!)
    if (world.season !== 'Winter' && personalFood < 5 && this.freeCarrySpace() >= 2 &&
        world.tickCount >= (this._roamBushScanUntil || 0) &&
        this.campHasStorageRoom && this.campHasStorageRoom(world) &&
        !(this._actLockDomain === 'common_roam' && world.tickCount < (this._actLockUntil || 0))) {
      this._roamBushScanUntil = world.tickCount + 25;
      const bush = this.findSpreadBerryBush ? this.findSpreadBerryBush(world, 7) : null;
      if (bush && (Math.abs(bush.x - this.x) + Math.abs(bush.y - this.y)) <= 7) {
        if (this.seekAndHarvest(world, T.BERRY_BUSH, 'Foraging berries', log, false, 7)) {
          this.setActivityLock('forage_trip', world.tickCount + 75);
          return true;
        }
      }
    }

    // 3. Opportunistic Hearth Priest gathering within 8 tiles
    if (npcs && Math.random() < 0.45) {
      for (let pi = 0; pi < npcs.length; pi++) {
        const pr = npcs[pi];
        if (!pr || pr === this || pr.isOffMapOrOut(world) || pr.calling !== 'Hearth Priest') continue;
        if (pr.action === 'Leading hearth gathering' && (Math.abs(pr.x - this.x) + Math.abs(pr.y - this.y)) <= 8) {
          if (Math.abs(pr.x - this.x) + Math.abs(pr.y - this.y) <= 2) {
            this.action = 'Listening to Chaplain';
            this._didStationaryWork = true;
            this.moveCooldown = 6;
            return true;
          }
          if (this.moveToward(world, pr.x, pr.y)) {
            this.action = 'Joining Chaplain gathering';
            return true;
          }
        }
      }
    }

    // 4. Committed staggered waypoint stroll (public-only waypoints + >18-tick stall re-pick!)
    if ((this.getActiveTaskCommit && this.getActiveTaskCommit(world)) || this.hasActiveWorkErrand(world)) {
      return false;
    }
    if (world.tickCount < (this._roamCooldownUntil || 0)) return false;
    if (this._roamX > 0 && world.tickCount < (this._roamUntil || 0)) {
      const preD = Math.abs(this._roamX - this.x) + Math.abs(this._roamY - this.y);
      if (preD < (this._roamBestDist || 999)) {
        this._roamBestDist = preD;
        this._roamStallTicks = 0;
      } else {
        this._roamStallTicks = (this._roamStallTicks || 0) + 1;
      }
      if (this._roamStallTicks > 18) {
        this._roamRepicks = ((this._roamRepicks || 0) + 1) % 6;
        this._roamX = 0;
        this._roamY = 0;
        this._roamUntil = 0;
        this._roamStallTicks = 0;
      }
    }

    if (this._roamX <= 0 || world.tickCount >= (this._roamUntil || 0) ||
        (Math.abs(this._roamX - this.x) + Math.abs(this._roamY - this.y)) <= 2) {
      if (!this.pickCommonfolkRoamWaypoint(world, npcs)) {
        this._roamCooldownUntil = world.tickCount + 35;
        return false;
      }
      this._roamPrevX = -1;
      this._roamPrevY = -1;
    }

    const rtx = this._roamX;
    const rty = this._roamY;
    const curDist = Math.abs(rtx - this.x) + Math.abs(rty - this.y);
    const W = world.w;
    const cfPrivG = world._commonfolkPrivateGrid;
    const sGrid = world.structureEstateGrid;
    const lGrid = world.lotEstateGrid;
    const D8 = Sim.NPCHelpers.DIRS_8;
    let bestNx = -1;
    let bestNy = -1;
    let bestDist = curDist;
    let bestScore = curDist;
    for (let i = 0; i < 8; i++) {
      const nx = this.x + D8[i][0];
      const ny = this.y + D8[i][1];
      if (!this.canStepBetween(world, this.x, this.y, nx, ny)) continue;
      const nt = world.grid[ny][nx];
      if (!nt || nt.isIndoors || nt.type.isDoor) continue;
      const nIdx = ny * W + nx;
      if (cfPrivG && cfPrivG[nIdx] !== 0) continue;
      if ((sGrid && sGrid[nIdx] > 0) || (lGrid && lGrid[nIdx] > 0)) {
        const eid = (sGrid && sGrid[nIdx] > 0) ? sGrid[nIdx] : lGrid[nIdx];
        const est = world._estateById ? world._estateById[eid] : null;
        if (!est || (!est.isTavern && !est.isBoardingHall)) continue;
      }
      const nd = Math.abs(rtx - nx) + Math.abs(rty - ny);
      const score = nd + ((nx === this._roamPrevX && ny === this._roamPrevY) ? 3 : 0);
      if (nd < curDist && score < bestScore) {
        bestScore = score;
        bestDist = nd;
        bestNx = nx;
        bestNy = ny;
      }
    }
    if (bestNx >= 0 && bestDist < curDist) {
      this._roamPrevX = this.x;
      this._roamPrevY = this.y;
      this._targetX = rtx;
      this._targetY = rty;
      this._lastStepMode = 'toward';
      this.commitFootstep(world, bestNx, bestNy, 4);
      this.setActivityLock('common_roam', world.tickCount + 55);
      this.action = 'Strolling valley paths';
      return true;
    }

    const fbStep = this._findNextStepBFSPass(world, rtx, rty, 22, false, 320, false);
    if (fbStep && (fbStep.x !== this.x || fbStep.y !== this.y)) {
      this._roamPrevX = this.x;
      this._roamPrevY = this.y;
      this._targetX = rtx;
      this._targetY = rty;
      this._lastStepMode = 'toward';
      this.commitFootstep(world, fbStep.x, fbStep.y, 4);
      this.setActivityLock('common_roam', world.tickCount + 55);
      this.action = 'Strolling valley paths';
      return true;
    }

    this._roamRepicks = ((this._roamRepicks || 0) + 1) % 6;
    this._roamX = 0;
    this._roamY = 0;
    this._roamUntil = 0;
    this._roamStallTicks = 0;
    this._roamPrevX = -1;
    this._roamPrevY = -1;
    this._roamCooldownUntil = world.tickCount + 35;
    return false;
  },

  // --- v2.0.1: CIVIC MOOT HALL PHYSICAL VOTING & TRIBUNAL ATTENDANCE ---

  stepMootHallVoting(world, npcs, log = null) {
    const sess = world && world.activeVoteSession;
    if (!sess || sess.tallied) return false;
    if (!this.alive || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.isCondemned) return false;
    if (this.getStage() === 'Child') return false;
    if (this.warmth >= 55) this._warmthRetreatLock = false;
    const mootMinWarmth = (world.ambientTemp < 0 || world.weather === 'Snow') ? 32 : 25;
    if (this.warmth < mootMinWarmth) {
      if (this.homeRoomId > 0) this._warmthRetreatLock = true;
      return false;
    }
    if (this.hunger < 22 || (this._warmthRetreatLock && this.warmth < 55) || (this._shelteringIndoors && this.warmth < 55)) {
      if (this.warmth < 55 && this._shelteringIndoors && this.homeRoomId > 0) this._warmthRetreatLock = true;
      return false;
    }
    if (this.combatTargetId > 0 || (this.detainedById || 0) > 0 || (this.escortPrisonerId || 0) > 0) return false;
    if (this.hasUncontrolledFireNear && this.hasUncontrolledFireNear(world, 2)) return false;
    if (this._actLockDomain === 'blood_shelter' && this.clearActivityLock) this.clearActivityLock('blood_shelter');

    if (sess.eligibleIds && sess.eligibleIds.length > 0 && sess.eligibleIds.indexOf(this.id) === -1) {
      return false;
    }

    if (this.voteSessionId !== sess.id) {
      this.voteSessionId = sess.id;
      this._voteUrnTicks = 0;
      this._voteLobbiedBy = 0;
      this._voteLobbyNudge = 0;
      this._voteLobbyCandidateId = 0;
      this.voteChoiceLabel = '';
      this.voteStage = (sess.ballots && sess.ballots[String(this.id)]) ? 3 : 1;
    }
    if (this.isSleeping) this.isSleeping = false;
    if (this.inLodging && this.exitBoardingLodging) {
      this.exitBoardingLodging(world, true);
    }

    const ux = sess.urnPos[0];
    const uy = sess.urnPos[1];
    const dx = sess.daisPos[0];
    const dy = sess.daisPos[1];
    const T = Sim.CONFIG.TILES;
    const curT = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    const urnDist = Math.max(Math.abs(this.x - ux), Math.abs(this.y - uy));
    const daisSlot = (sess.isMootHall && world.getCouncilDaisSlot) ? world.getCouncilDaisSlot(this, sess.daisPos) : null;
    const doorsOpen = sess.doorsOpen !== false;

    const tryMootLobbying = () => {
      if (this._voteLobbiedBy || !npcs) return;
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || !o.alive || o.isOffMap || o.voteSessionId !== sess.id) continue;
        const od = Math.max(Math.abs(o.x - this.x), Math.abs(o.y - this.y));
        if (od > 2) continue;
        const isSilver = Boolean(o.hasTrait && o.hasTrait('silver_tongued'));
        const oSoc = (o.societyId > 0 && o.societyType === 'syndicate' && o.societyRank === 'leader' && world.getSocietyById)
          ? world.getSocietyById(o.societyId)
          : null;
        const isSyndicateBuy = Boolean(oSoc && oSoc.active && (oSoc.stash || 0) >= 5);
        if (!isSilver && !isSyndicateBuy) continue;

        this._voteLobbiedBy = o.id;
        const lKind = isSyndicateBuy ? 'syndicate_bribe' : 'silver_tongued';
        if (isSyndicateBuy) {
          oSoc.stash -= 1;
          oSoc.bribes = (oSoc.bribes || 0) + 1;
        }
        if (sess.kind === 'charter') {
          this._voteLobbyNudge = isSyndicateBuy ? (sess.charterType === 'tavern' ? 1.8 : -1.5) : 1.1;
        } else {
          this._voteLobbyCandidateId = o.id;
          this._voteLobbyNudge = isSyndicateBuy ? 3.5 : 2.2;
        }
        if (!sess.lobbyEvents) sess.lobbyEvents = [];
        sess.lobbyEvents.push({ tick: world.tickCount, lobbyistId: o.id, targetId: this.id, kind: lKind });
        if (world.stats) world.stats.councilLobbyActs = (world.stats.councilLobbyActs || 0) + 1;
        if (!o.isCommonfolk && o.say) {
          o.say(
            isSyndicateBuy ? `A quiet word before the urn, ${this.name}...` : `Hear me out on this vote, ${this.name}.`,
            'social',
            false
          );
        }
        break;
      }
    };

    // Branch A: Sitting Councilors march straight onto the North Dais first & preside throughout the session
    if (daisSlot) {
      const seatOnDais = () => {
        this.facingX = 0;
        this.facingY = 1;
        this.isPresidingOnDais = true;
        if (!sess.ballots || !sess.ballots[String(this.id)]) {
          if (world.recordPhysicalBallot) world.recordPhysicalBallot(this, sess, npcs);
          const rec = sess.ballots && sess.ballots[String(this.id)];
          this.voteChoiceLabel = (rec && rec.label) || 'ballot';
          this.voteStage = 3;
        }
        this.action = daisSlot.role === 'Reeve'
          ? `Presiding over ${sess.title || 'Council vote'}`
          : 'Sitting on Council dais';
        this._didStationaryWork = true;
        this.moveCooldown = 4;
      };
      if (this.x === daisSlot.x && this.y === daisSlot.y) {
        seatOnDais();
        return true;
      }
      this.isPresidingOnDais = false;
      if (this.moveToward(world, daisSlot.x, daisSlot.y)) {
        if (this.x === daisSlot.x && this.y === daisSlot.y) {
          seatOnDais();
        } else {
          this.action = daisSlot.role === 'Reeve' ? 'Taking the Council Dais' : 'Taking seat on Council dais';
        }
        return true;
      }
      return false;
    }

    // Branch B: Non-council citizens wait outside on the forecourt until the Council is seated and doors open
    if (!doorsOpen) {
      this.isPresidingOnDais = false;
      const doorX = sess.doorPos[0];
      const doorY = sess.doorPos[1];
      const inHall = Boolean(sess.roomId > 0 && curT && curT.isIndoors && curT.roomId === sess.roomId);
      const onEntranceLane = (this.x === doorX && this.y === doorY) || (this.x === doorX && this.y === doorY + 1);
      let stacked = false;
      if (npcs) {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (o && o !== this && o.alive && !o.isOffMap && !o.inLodging && o.x === this.x && o.y === this.y) {
            stacked = true;
            break;
          }
        }
      }
      const onValidWaitSpot = !inHall && !onEntranceLane && !stacked &&
        this.y > doorY && this.y <= doorY + 3 && Math.abs(this.x - doorX) <= 3 &&
        curT && (world.isTileWalkable ? world.isTileWalkable(curT) : (curT.type && curT.type.walkable)) && curT.type !== T.WATER && !curT.onFire;
      if (onValidWaitSpot) {
        this.facingX = 0;
        this.facingY = -1;
        tryMootLobbying();
        this.action = 'Waiting outside Town Hall for Council';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }

      const startIdx = this.id % MOOT_FORECOURT_OFFSETS.length;
      let waitX = -1, waitY = -1;
      let fallbackX = -1, fallbackY = -1;
      for (let oi = 0; oi < MOOT_FORECOURT_OFFSETS.length; oi++) {
        const off = MOOT_FORECOURT_OFFSETS[(startIdx + oi) % MOOT_FORECOURT_OFFSETS.length];
        const tx = doorX + off[0];
        const ty = doorY + off[1];
        if (!world.inBounds(tx, ty)) continue;
        const tt = world.grid[ty][tx];
        if (!tt || !(world.isTileWalkable ? world.isTileWalkable(tt) : (tt.type && tt.type.walkable)) || tt.type === T.WATER || tt.onFire) continue;
        if (sess.roomId > 0 && tt.isIndoors && tt.roomId === sess.roomId) continue;
        if (fallbackX < 0) { fallbackX = tx; fallbackY = ty; }
        let taken = false;
        if (npcs) {
          for (let ni = 0; ni < npcs.length; ni++) {
            const o = npcs[ni];
            if (o && o !== this && o.alive && !o.isOffMap && !o.inLodging && o.x === tx && o.y === ty) {
              taken = true;
              break;
            }
          }
        }
        if (!taken) {
          waitX = tx;
          waitY = ty;
          break;
        }
      }
      if (waitX < 0) { waitX = fallbackX; waitY = fallbackY; }
      if (waitX >= 0 && this.moveToward(world, waitX, waitY)) {
        if (this.x === waitX && this.y === waitY) {
          this.facingX = 0;
          this.facingY = -1;
          tryMootLobbying();
          this.action = 'Waiting outside Town Hall for Council';
        } else {
          const distWait = Math.max(Math.abs(this.x - doorX), Math.abs(this.y - (doorY + 2)));
          this.action = distWait <= 4 ? 'Waiting outside Town Hall for Council' : 'Gathering outside Town Hall';
        }
        return true;
      }
      if (!inHall && !onEntranceLane && Math.max(Math.abs(this.x - doorX), Math.abs(this.y - doorY)) <= 4) {
        this.facingX = 0;
        this.facingY = -1;
        tryMootLobbying();
        this.action = 'Waiting outside Town Hall for Council';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      return false;
    }

    if (this.voteStage === 1) {
      // Stepside lobbying hook: [silver_tongued] or Syndicate ringleader (stash >= 5) nudges approaching voters
      if (urnDist <= 5) tryMootLobbying();

      const inHallOk = !sess.isMootHall || sess.roomId <= 0 ||
                       (curT && curT.isIndoors && curT.roomId === sess.roomId) ||
                       (this.x === ux && this.y === uy);
      if (urnDist <= 1 && inHallOk) {
        const preview = world.computeNpcBallot ? world.computeNpcBallot(this, sess, npcs) : { label: 'ballot' };
        this.voteChoiceLabel = preview.label || 'ballot';
        this.voteStage = 2;
        this._voteUrnTicks = 0;
        if (!this.isCommonfolk && this.say) {
          this.say(`Casting ballot: ${this.voteChoiceLabel}.`, 'social', false);
        }
        this.action = `Casting ballot: ${this.voteChoiceLabel}`;
        this._didStationaryWork = true;
        this.moveCooldown = 2;
        return true;
      }

      const moved = urnDist <= 2 ? this.moveAdjacentTo(world, ux, uy) : this.moveToward(world, ux, uy);
      if (moved) {
        this.action = sess.isMootHall ? 'Heading to Town Hall for Council vote' : 'Heading to Town Square for Council vote';
        return true;
      }
      // Fallback: stand near dais if urn tile briefly crowded
      if (this.moveToward(world, dx, dy)) {
        this.action = sess.isMootHall ? 'Heading to Town Hall for Council vote' : 'Heading to Town Square for Council vote';
        return true;
      }
      return false;
    }

    if (this.voteStage === 2) {
      this._voteUrnTicks = (this._voteUrnTicks || 0) + 1;
      this.action = `Casting ballot: ${this.voteChoiceLabel || 'at Ballot Urn'}`;
      this._didStationaryWork = true;
      this.moveCooldown = 1;
      const castNeed = 10 + (this.id % 6);
      if (this._voteUrnTicks >= castNeed) {
        if (world.recordPhysicalBallot) world.recordPhysicalBallot(this, sess, npcs);
        this.voteStage = 3;
      }
      return true;
    }

    // voteStage === 3: non-council townsfolk take pews facing North (sitting Councilors are handled by Branch A)
    this.isPresidingOnDais = false;
    const onTransit = curT && (Sim.isAnyDoorTile(curT.type) || curT.type === T.LOFT_STAIRS);
    const onUrn = (this.x === ux && this.y === uy);
    const onPew = Boolean(curT && curT.type === T.MOOT_BENCH);
    let displacedBySeated = false;
    if (npcs) {
      for (let i = 0; i < npcs.length; i++) {
        const o = npcs[i];
        if (!o || o === this || !o.alive || o.isOffMap || o.inLodging || o.x !== this.x || o.y !== this.y) continue;
        if (o._mootSeatedSessionId === sess.id && o._mootSeatedX === this.x && o._mootSeatedY === this.y && o.id < this.id) {
          displacedBySeated = true;
          break;
        }
      }
    }
    const benches = (sess.isMootHall && world.mootHall && world.mootHall.benches) ? world.mootHall.benches : null;
    if (onPew && !displacedBySeated && !onTransit && !onUrn) {
      this._mootSeatedSessionId = sess.id;
      this._mootSeatedX = this.x;
      this._mootSeatedY = this.y;
      this.facingX = 0;
      this.facingY = -1;
      this.action = 'Attending Council session';
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }
    if (benches && benches.length > 0 && (!onPew || displacedBySeated)) {
      const startIdx = this.id % benches.length;
      let bestBx = -1, bestBy = -1, bestBd = 9999;
      for (let bi = 0; bi < benches.length; bi++) {
        const b = benches[(startIdx + bi) % benches.length];
        const bx = b[0], by = b[1];
        if (!world.inBounds(bx, by)) continue;
        let taken = false;
        if (npcs) {
          for (let oi = 0; oi < npcs.length; oi++) {
            const o = npcs[oi];
            if (!o || o === this || !o.alive || o.isOffMap || o.inLodging) continue;
            if ((o.x === bx && o.y === by) ||
                (o._mootSeatedSessionId === sess.id && o._mootSeatedX === bx && o._mootSeatedY === by)) {
              taken = true;
              break;
            }
          }
        }
        if (taken) continue;
        const bd = Math.abs(bx - this.x) + Math.abs(by - this.y);
        if (bd < bestBd) { bestBd = bd; bestBx = bx; bestBy = by; }
      }
      if (bestBx >= 0 && (bestBx !== this.x || bestBy !== this.y) && this.moveToward(world, bestBx, bestBy)) {
        if (this.x === bestBx && this.y === bestBy) {
          this._mootSeatedSessionId = sess.id;
          this._mootSeatedX = bestBx;
          this._mootSeatedY = bestBy;
          this.facingX = 0;
          this.facingY = -1;
          this.action = 'Attending Council session';
        } else {
          this.action = 'Taking a Town Hall pew';
        }
        return true;
      }
    }
    const stacked = displacedBySeated;
    if (onUrn || onTransit || stacked) {
      let openSpot = null;
      if (sess.isMootHall && sess.roomId > 0 && world.findOpenIndoorFloorTile) {
        openSpot = world.findOpenIndoorFloorTile(sess.roomId, dx, dy, npcs, this.id);
      } else {
        const D8 = Sim.NPCHelpers.DIRS_8;
        for (let di = 0; di < D8.length; di++) {
          const tx = dx + D8[di][0] * (1 + (this.id % 2));
          const ty = dy + D8[di][1] * (1 + ((this.id >> 1) % 2));
          if (!world.inBounds(tx, ty)) continue;
          const tt = world.grid[ty][tx];
          if (!tt || !tt.type.walkable || tt.type === T.WATER || tt.onFire) continue;
          if (tx === ux && ty === uy) continue;
          openSpot = { x: tx, y: ty };
          break;
        }
      }
      if (openSpot && (openSpot.x !== this.x || openSpot.y !== this.y) && this.moveToward(world, openSpot.x, openSpot.y)) {
        this.action = 'Attending Council session';
        return true;
      }
    }
    this.facingX = 0;
    this.facingY = -1;
    this.action = 'Attending Council session';
    this._didStationaryWork = true;
    this.moveCooldown = 4;
    return true;
  },

  stepTribunalAttendance(world, npcs, log = null) {
    const h = world && world.activeTribunalHearing;
    if (!h) return false;
    const isCouncilor = (this.id === h.reeveId || this.id === h.wardenId || this.id === h.stewardId) && this.id !== h.accusedId;
    if (this.id !== h.accusedId && this.id !== h.officerId && this.id !== h.leadAccuserId && !isCouncilor) return false;
    if (!this.alive || this.isOffMapOrOut(world) || this.isImprisoned) return false;
    if (this.hunger < 22 || this.warmth < 22 || this.combatTargetId > 0) return false;
    if (this.hasUncontrolledFireNear && this.hasUncontrolledFireNear(world, 2)) return false;
    if (this._actLockDomain === 'blood_shelter' && this.clearActivityLock) this.clearActivityLock('blood_shelter');

    if (this.isSleeping) this.isSleeping = false;
    const daisSlot = (isCouncilor && world.getCouncilDaisSlot) ? world.getCouncilDaisSlot(this, h.daisPos) : null;
    if (daisSlot) {
      if (this.x === daisSlot.x && this.y === daisSlot.y) {
        this.facingX = 0;
        this.facingY = 1;
        this.isPresidingOnDais = true;
        this.action = daisSlot.role === 'Reeve' ? 'Presiding over Trial' : 'Sitting on Council dais';
        this._didStationaryWork = true;
        this.moveCooldown = 3;
        return true;
      }
      this.isPresidingOnDais = false;
      if (this.moveToward(world, daisSlot.x, daisSlot.y)) {
        if (this.x === daisSlot.x && this.y === daisSlot.y) {
          this.facingX = 0;
          this.facingY = 1;
          this.isPresidingOnDais = true;
          this.action = daisSlot.role === 'Reeve' ? 'Presiding over Trial' : 'Sitting on Council dais';
        } else {
          this.action = daisSlot.role === 'Reeve' ? 'Taking the Council Dais' : 'Taking seat on Council dais';
        }
        return true;
      }
    }
    this.isPresidingOnDais = false;
    const dx = h.daisPos[0];
    const dy = h.daisPos[1];
    const dist = Math.max(Math.abs(this.x - dx), Math.abs(this.y - dy));
    if (dist <= 3 && this.id !== h.accusedId && world.mootHall && world.mootHall.benches && world.mootHall.benches.length > 0) {
      const T = Sim.CONFIG.TILES;
      const curT = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
      if (curT && curT.type === T.MOOT_BENCH) {
        this.facingX = 0;
        this.facingY = -1;
      } else {
        const benches = world.mootHall.benches;
        for (let bi = 0; bi < benches.length; bi++) {
          const b = benches[(this.id + bi) % benches.length];
          let taken = false;
          if (npcs) {
            for (let oi = 0; oi < npcs.length; oi++) {
              const o = npcs[oi];
              if (o && o !== this && o.alive && !o.isOffMap && o.x === b[0] && o.y === b[1]) { taken = true; break; }
            }
          }
          if (!taken && this.moveToward(world, b[0], b[1])) {
            if (this.x === b[0] && this.y === b[1]) {
              this.facingX = 0;
              this.facingY = -1;
            }
            this.action = 'Taking a seat for Trial';
            return true;
          }
        }
      }
    }
    if (dist <= 2) {
      this.facingX = 0;
      this.facingY = -1;
      this.action = 'Convening Trial at Town Hall';
      this._didStationaryWork = true;
      this.moveCooldown = 3;
      return true;
    }
    if (this.moveToward(world, dx, dy)) {
      this.action = 'Summoned to Town Hall Trial';
      return true;
    }
    return false;
  },

  stepActiveArenaFighter(world, npcs, log = null) {
    const bout = world && world.activeArenaBout;
    if (!bout || bout.id !== this.inArenaBoutId) {
      this.inArenaBoutId = 0;
      return false;
    }
    const isA = bout.fighterAId === this.id;
    const oppName = isA ? bout.fighterBName : bout.fighterAName;
    const spotX = isA ? (bout.cx - 1) : (bout.cx + 1);
    const spotY = bout.cy;
    if (bout.state === 'fighting' || (this.x === spotX && this.y === spotY)) {
      this.facingX = isA ? 1 : -1;
      this.facingY = 0;
      this.action = `Fighting in Arena bout vs ${oppName}`;
      this._didStationaryWork = true;
      this.moveCooldown = 2;
      return true;
    }
    if (this.moveToward(world, spotX, spotY)) {
      this.action = `Heading to Dueling Arena vs ${oppName}`;
      return true;
    }
    return false;
  },

  stepArenaSpectating(world, npcs, log = null) {
    const bout = world && world.activeArenaBout;
    if (!bout || this.inArenaBoutId > 0 || this.id === bout.fighterAId || this.id === bout.fighterBId) return false;
    if (this.onCd(Sim.CD.ARENA_SPECTATE, world.tickCount)) return false;
    if (this._funPropTargetId > 0 && world.tickCount < (this._funPropWalkUntil || 0)) return false;
    if (this._lastFunPropKind === 'arena' && (world.tickCount - (this._lastFunPropTick ?? -9999)) < 900 &&
        ((world._bardStages && world._bardStages.length > 0) || (world._diceTables && world._diceTables.length > 0)) &&
        !this.hasTrait('brawler') && !this.hasTrait('vengeful')) {
      return false;
    }
    if ((this.fun ?? 65) >= 82) return false;
    const dCenter = Math.max(Math.abs(this.x - bout.cx), Math.abs(this.y - bout.cy));
    if (dCenter > 16) return false;
    if (bout.spectatorIds && bout.spectatorIds.indexOf(this.id) === -1 && bout.spectatorIds.length < 16) {
      bout.spectatorIds.push(this.id);
    }
    const onRing = (dCenter === 3 || dCenter === 2) && !(this.x >= bout.x0 + 1 && this.x <= bout.x0 + 3 && this.y >= bout.y0 + 1 && this.y <= bout.y0 + 3);
    if (onRing) {
      this.facingX = Math.sign(bout.cx - this.x);
      this.facingY = Math.sign(bout.cy - this.y);
      this.action = 'Cheering at the Dueling Arena';
      this._didStationaryWork = true;
      this.moveCooldown = 5;
      return true;
    }
    const angle = ((this.id * 13) % 16) * (Math.PI * 2 / 16);
    const rx = Math.max(1, Math.min(world.w - 2, bout.cx + Math.round(Math.cos(angle) * 3)));
    const ry = Math.max(1, Math.min(world.h - 2, bout.cy + Math.round(Math.sin(angle) * 3)));
    if (this.moveToward(world, rx, ry)) {
      this.action = 'Heading to Dueling Arena';
      return true;
    }
    return false;
  },

  tryThrowTomatoAtPillory(world, npcs, log = null) {
    if (!world || !world._pillories || world._pillories.length === 0) return false;
    if (this.onCd(Sim.CD.TOMATO, world.tickCount)) return false;
    if (this.hasTrait('pacifist') || this.inPillory || this.isImprisoned) return false;
    const T = Sim.CONFIG.TILES;
    const hasTraitBonus = Boolean(
      this.hasTrait('vengeful') || this.hasTrait('brawler') || this.hasTrait('festive') || this.hasTrait('gossip')
    );
    const lowFun = (this.fun ?? 65) < 68;
    let bestPrisoner = null;
    let bestD = 999;
    let bestLowTrust = false;
    for (let i = 0; i < world._pillories.length; i++) {
      const ref = world._pillories[i];
      if (!ref || !world.inBounds(ref.x, ref.y) || world.grid[ref.y][ref.x].type !== T.PILLORY) continue;
      const occ = world.getPilloryOccupant ? world.getPilloryOccupant(ref.x, ref.y, npcs) : null;
      if (!occ || occ === this) continue;
      const dx = Math.abs(occ.x - this.x);
      const dy = Math.abs(occ.y - this.y);
      const cheb = Math.max(dx, dy);
      const manh = dx + dy;
      const hasLowTrust = Boolean(this.getTrust && this.getTrust(occ.id) < -0.05);
      const isEagerHere = hasLowTrust || hasTraitBonus || lowFun;
      const maxCheb = isEagerHere ? 34 : 26;
      const maxManh = isEagerHere ? 44 : 34;
      if (cheb <= maxCheb && manh <= maxManh && manh < bestD) {
        bestD = manh;
        bestPrisoner = occ;
        bestLowTrust = hasLowTrust;
      }
    }
    if (!bestPrisoner) {
      if (this._actLockDomain === 'pillory_jeer' && this.clearActivityLock) this.clearActivityLock('pillory_jeer');
      return false;
    }
    const lockedJeer = this._actLockDomain === 'pillory_jeer' && world.tickCount < (this._actLockUntil || 0);
    const eager = bestLowTrust || hasTraitBonus || lowFun;
    if (!lockedJeer && !eager && Math.random() > 0.80) return false;
    const chebD = Math.max(Math.abs(bestPrisoner.x - this.x), Math.abs(bestPrisoner.y - this.y));
    if (chebD >= 1 && chebD <= 4) {
      this.facingX = Math.sign(bestPrisoner.x - this.x);
      this.facingY = Math.sign(bestPrisoner.y - this.y);
      if (world.spawnTomatoThrow) world.spawnTomatoThrow(this, bestPrisoner);
      if (this.adjustFun) this.adjustFun(18);
      if (this.clearActivityLock) this.clearActivityLock('pillory_jeer');
      this.setCd(Sim.CD.TOMATO, world.tickCount + 75);
      this.action = `Throwing rotten tomatoes at ${bestPrisoner.name}!`;
      if (this.thoughtCooldown <= 0 && !this.isCommonfolk && Math.random() < 0.75) {
        this.say(`${Sim.pickBark(SOCIAL_BARKS_TOMATO_THROW, this, world, 41)} ${bestPrisoner.name}!`, 'social', false);
      }
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      return true;
    }
    // Pick nearest walkable outdoor tile at Chebyshev distance 2..3 around the occupied pillory
    let bestTx = -1;
    let bestTy = -1;
    let bestDist = 999;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const c = Math.max(Math.abs(dx), Math.abs(dy));
        if (c < 2 || c > 3) continue;
        const ax = bestPrisoner.x + dx;
        const ay = bestPrisoner.y + dy;
        if (!world.inBounds(ax, ay)) continue;
        const at = world.grid[ay][ax];
        if (!at || at.isIndoors || !this.isPassableForPath(at)) continue;
        const ad = Math.abs(ax - this.x) + Math.abs(ay - this.y);
        if (ad < bestDist) {
          bestDist = ad;
          bestTx = ax;
          bestTy = ay;
        }
      }
    }
    const moved = (bestTx >= 0 && this.moveToward(world, bestTx, bestTy)) ||
                  this.moveAdjacentTo(world, bestPrisoner.x, bestPrisoner.y);
    if (moved) {
      if (this.setActivityLock) this.setActivityLock('pillory_jeer', world.tickCount + 55, bestPrisoner.x, bestPrisoner.y, 'pillory_jeer');
      this.action = `Heading to jeer ${bestPrisoner.name} at Stocks`;
      return true;
    }
    if (this.clearActivityLock) this.clearActivityLock('pillory_jeer');
    return false;
  },

  canUseEntertainmentPropNow(world, prop) {
    if (!world || !prop || !world.inBounds(prop.x0, prop.y0)) return false;
    const t = world.grid[prop.y0][prop.x0];
    if (!t || t.onFire) return false;
    if (world.isTileUnlocked && !world.isTileUnlocked(prop.x0, prop.y0)) return false;
    const hr = world.hour;
    const isNightOwl = this.hasTrait && this.hasTrait('night_owl');
    if (prop.kind === 'story_firepit') {
      const coldOrWinter = world.season === 'Winter' || (world.ambientTemp ?? 12) < 8;
      return coldOrWinter || hr >= 16.0 || hr < 3.0;
    }
    if (t.isIndoors) {
      return isNightOwl ? (hr >= 8.0 || hr < 2.0) : (hr >= 8.0 && hr <= 22.5);
    }
    const isLit = world.getLightLevelAt ? (world.getLightLevelAt(prop.x0, prop.y0) > 0) : false;
    const nightOk = isNightOwl && isLit && (hr >= 21.0 || hr < 2.0);
    return ((hr >= 8.0 && hr <= 21.0) || nightOk) && world.weather !== 'Snow' && world.weather !== 'Rain';
  },

  startEntertainmentSession(world, prop, mode, actorX, actorY, npcs = null) {
    if (!world || !prop || !mode) return false;
    const simSpeed = (Sim.App && Sim.App.simSpeed > 0) ? Sim.App.simSpeed : 1;
    const fps = (Sim.App && Sim.App.currentFps > 20)
      ? Sim.App.currentFps
      : ((Sim.Logger && Sim.Logger._fps > 20) ? Sim.Logger._fps : 60);
    const baseTicks = Sim.computeEntertainmentSessionTicks
      ? Sim.computeEntertainmentSessionTicks(simSpeed, fps)
      : 9;
    const isBrowserLive = typeof requestAnimationFrame === 'function' && Boolean(Sim.App && Sim.App.world);
    const nowMs = isBrowserLive ? Date.now() : 0;

    let sessionTicks = baseTicks;
    let waitTicks = 0;
    let dicePartnerId = 0;
    if (mode === 'bard') {
      sessionTicks = Math.max(24, baseTicks);
    } else if (mode === 'bard_listen') {
      sessionTicks = Math.max(12, baseTicks);
    } else if (mode === 'dice' || mode === 'hnefatafl' || mode === 'quoits') {
      const roster = npcs || world._npcsRef;
      let partner = null;
      if (roster) {
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (!o || o === this || !o.alive || o.isOffMap) continue;
          if (o.entPropId === prop.id && o.entMode === mode) {
            partner = o;
            break;
          }
        }
      }
      if (partner) {
        dicePartnerId = partner.id;
        partner._entWaitTicks = 0;
        partner._entDicePartnerId = this.id;
        partner.entTicksLeft = Math.max(partner.entTicksLeft || 0, 10);
        sessionTicks = Math.max(12, baseTicks);
      } else {
        waitTicks = 12;
        sessionTicks = Math.max(20, baseTicks);
      }
    } else if (mode === 'firepit' || mode === 'maypole') {
      sessionTicks = Math.max(16, baseTicks);
    }

    this._funPropTargetId = 0;
    this._funPropTargetKind = '';
    this._funPropWalkUntil = 0;
    this.entPropId = prop.id;
    this.entMode = mode;
    this.entTicksLeft = sessionTicks;
    this.entPhase = 0;
    this._entWaitTicks = waitTicks;
    this._entDicePartnerId = dicePartnerId;
    this._entMinEndMs = isBrowserLive ? (nowMs + 2400) : 0;
    this._entMaxEndMs = isBrowserLive ? (nowMs + 3400) : 0;
    this._entRewardGranted = false;
    this.x = actorX;
    this.y = actorY;
    this.rx = actorX;
    this.ry = actorY;
    this._didStationaryWork = true;
    this.moveCooldown = 0;
    if (mode === 'bard_listen') {
      prop.spectatorCount = (prop.spectatorCount || 0) + 1;
    } else {
      prop.useCount = (prop.useCount || 0) + 1;
      prop.lastUsedTick = world.tickCount;
    }
    const recKind = mode === 'bard_listen' ? 'bard' : mode;
    if (this.recordFunPropUse) this.recordFunPropUse(recKind, prop.id, world.tickCount);
    if (mode !== 'bard_listen') {
      prop.activeMode = mode;
      prop.activeNpcId = this.id;
      prop.activeActorX = actorX;
      prop.activeActorY = actorY;
      prop.activeStartTick = world.tickCount;
      prop.activeUntilTick = world.tickCount + sessionTicks + 2;
    } else if ((prop.activeUntilTick || 0) < world.tickCount + sessionTicks) {
      prop.activeUntilTick = world.tickCount + sessionTicks + 2;
    }
    if (mode === 'archery') {
      this.facingX = 0; this.facingY = -1;
      this.action = 'Practicing archery';
    } else if (mode === 'dice' || mode === 'hnefatafl' || mode === 'quoits') {
      this.facingX = Math.sign(prop.x0 - this.x);
      this.facingY = Math.sign(prop.y0 - this.y);
      const gLabel = mode === 'hnefatafl' ? 'Hnefatafl' : (mode === 'quoits' ? 'quoits' : 'dice');
      if (dicePartnerId > 0) {
        this.action = `Playing ${gLabel} at game board`;
      } else {
        this.action = `Inviting players to ${gLabel}`;
        if (this.thoughtCooldown <= 0 && this.say) {
          this.say(`Anyone up for a round of ${gLabel}?`, 'social', false);
        }
      }
    } else if (mode === 'firepit') {
      this.facingX = Math.sign(prop.x0 - this.x);
      this.facingY = Math.sign(prop.y0 - this.y);
      this.action = 'Sharing tales by the firepit';
    } else if (mode === 'sparring') {
      this.facingX = Math.sign(prop.x0 - this.x);
      this.facingY = Math.sign(prop.y0 - this.y);
      this.action = 'Sparring with training dummy';
    } else if (mode === 'maypole') {
      this.facingX = Math.sign(prop.x0 - this.x);
      this.facingY = Math.sign(prop.y0 - this.y);
      this.action = 'Dancing round the Maypole';
    } else if (mode === 'bowling') {
      this.facingX = Math.sign(prop.x0 - this.x);
      this.facingY = Math.sign(prop.y0 - this.y);
      this.action = 'Bowling a frame at the lane';
    } else if (mode === 'bard') {
      this.facingX = 0; this.facingY = 1;
      this.action = 'Performing on Bard Stage';
      if (this.thoughtCooldown <= 0 && this.say) {
        const line = ((this.id + (world.day || 1)) % 2 === 0)
          ? 'Gather round — time for a tune!'
          : 'Let us liven up the square!';
        this.say(line, 'social', false);
      }
    } else {
      this.facingX = 0; this.facingY = -1;
      this.action = 'Listening to lute performance';
    }
    return true;
  },

  stepActiveEntertainmentSession(world, npcs, log = null) {
    if (!world || !this.entPropId) return false;
    const prop = world.getPlayerPropById ? world.getPlayerPropById(this.entPropId) : null;
    const clearEnt = () => {
      this.entPropId = 0;
      this.entMode = '';
      this.entTicksLeft = 0;
      this.entPhase = 0;
      this._entWaitTicks = 0;
      this._entDicePartnerId = 0;
      this._entMinEndMs = 0;
      this._entMaxEndMs = 0;
      this._entRewardGranted = false;
    };
    // Abort early ONLY for genuine emergencies
    const curT = world.inBounds(this.x, this.y) ? world.grid[this.y][this.x] : null;
    const emergency = !prop || !this.alive || this.inPillory || this.isImprisoned ||
      this.isExiled || this.isCondemned || this.combatTargetId > 0 ||
      this.hunger < 18 || this.warmth < 18 ||
      (curT && curT.onFire) ||
      (this.hasUncontrolledFireNear && this.hasUncontrolledFireNear(world, 3));
    if (emergency) {
      if (prop && prop.activeNpcId === this.id) {
        prop.activeUntilTick = 0;
        prop.activeMode = '';
        prop.activeNpcId = 0;
      }
      clearEnt();
      return false;
    }

    const mode = this.entMode;
    this.entPhase = (this.entPhase || 0) + 1;
    this.entTicksLeft = (this.entTicksLeft || 0) - 1;
    this.isSleeping = false;
    this._didStationaryWork = true;
    this.moveCooldown = 0;

    if (mode === 'archery') {
      this.facingX = 0; this.facingY = -1;
      this.action = 'Practicing archery';
    } else if (mode === 'dice' || mode === 'hnefatafl' || mode === 'quoits') {
      this.facingX = Math.sign(prop.x0 - this.x);
      this.facingY = Math.sign(prop.y0 - this.y);
      const gLabel = mode === 'hnefatafl' ? 'Hnefatafl' : (mode === 'quoits' ? 'quoits' : 'dice');
      if (this._entWaitTicks > 0) {
        this._entWaitTicks--;
        this.action = `Inviting players to ${gLabel}`;
        if (this._entWaitTicks === 0 && this._entDicePartnerId === 0) {
          this.entTicksLeft = Math.max(this.entTicksLeft, 8);
        }
      } else if (this._entDicePartnerId > 0) {
        this.action = `Playing ${gLabel} at game board`;
      } else {
        this.action = `Playing ${gLabel} solo`;
      }
    } else if (mode === 'firepit') {
      this.warmth = Math.min(100, (this.warmth || 50) + 2.5);
      this.action = 'Sharing tales by the firepit';
    } else if (mode === 'sparring') {
      this.action = 'Sparring with training dummy';
    } else if (mode === 'maypole') {
      this.action = 'Dancing round the Maypole';
    } else if (mode === 'bowling') {
      this.facingX = Math.sign(prop.x0 - this.x);
      this.facingY = Math.sign(prop.y0 - this.y);
      this.action = 'Bowling a frame at the lane';
    } else if (mode === 'bard') {
      this.facingX = 0; this.facingY = 1;
      this.action = 'Performing on Bard Stage';
    } else {
      this.facingX = 0; this.facingY = -1;
      this.action = 'Listening to lute performance';
    }

    if (mode !== 'bard_listen' && (prop.activeNpcId === this.id || prop.activeNpcId === 0)) {
      prop.activeMode = mode;
      prop.activeNpcId = this.id;
      prop.activeActorX = this.x;
      prop.activeActorY = this.y;
      prop.activeUntilTick = world.tickCount + ((mode === 'dice' || mode === 'hnefatafl' || mode === 'quoits') && this._entWaitTicks > 0 ? 4 : 2);
    }
    if (this.adjustFun) this.adjustFun(0.25);

    const nowMs = (this._entMinEndMs > 0 || this._entMaxEndMs > 0) ? Date.now() : 0;
    const wallHold = this._entMinEndMs > 0 && nowMs < this._entMinEndMs && this.entTicksLeft > -240;
    const wallDone = this._entMaxEndMs > 0 && nowMs >= this._entMaxEndMs && this.entPhase >= 5;
    if (!wallDone && (this.entTicksLeft > 0 || wallHold)) {
      return true;
    }

    if (!this._entRewardGranted && this.adjustFun) {
      this._entRewardGranted = true;
      const bonus = mode === 'bard_listen'
        ? 14
        : (mode === 'bard' || mode === 'maypole' || mode === 'bowling'
          ? 16
          : (mode === 'firepit'
            ? 15
            : ((mode === 'dice' || mode === 'hnefatafl' || mode === 'quoits') ? (this._entDicePartnerId > 0 ? 16 : 12) : 12)));
      this.adjustFun(bonus);
    }
    if ((mode === 'dice' || mode === 'hnefatafl' || mode === 'quoits') && this._entDicePartnerId > 0 && this.adjustTrust) {
      this.adjustTrust(this._entDicePartnerId, 0.04);
    }
    if (mode === 'bard') {
      prop.lastUsedTick = world.tickCount;
    }
    if (mode !== 'bard_listen' && prop.activeNpcId === this.id) {
      prop.activeUntilTick = 0;
      prop.activeMode = '';
      prop.activeNpcId = 0;
    }
    this.setCd(Sim.CD.FUN_PROP, world.tickCount + 180);
    clearEnt();
    return true;
  },

  stepBenchRestAndParkAdmire(world, npcs, log = null) {
    if (!world || !world.playerProps || world.playerProps.length === 0) {
      this._benchPropId = 0;
      return false;
    }
    if (this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned || this.inPillory || this.isCondemned) {
      this._benchPropId = 0;
      return false;
    }
    const T = Sim.CONFIG.TILES;
    const releaseBench = (cdTicks = 220) => {
      this._benchPropId = 0;
      this._benchX = -1;
      this._benchY = -1;
      this._benchUntil = 0;
      if (this.setCd) this.setCd(Sim.CD.BENCH_REST, world.tickCount + cdTicks);
    };

    // 1. Continue active bench sit / walk-to-bench
    if (this._benchPropId > 0) {
      const bx = this._benchX;
      const by = this._benchY;
      const bt = world.inBounds(bx, by) ? world.grid[by][bx] : null;
      if (!bt || bt.onFire || bt.type !== T.DECOR_BENCH ||
          world.tickCount >= (this._benchUntil || 0) ||
          this.hunger < 32 || this.warmth < 32) {
        releaseBench(220);
        return false;
      }
      if (this.x === bx && this.y === by) {
        this.energy = Math.min(100, (this.energy || 0) + 0.55);
        if (this.adjustPsyche) this.adjustPsyche(0.08, 'bench_rest');
        if (this.adjustFun) this.adjustFun(0.25);
        this.action = 'Resting on a park bench';
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        // Spark natural neighbor chat if another villager is seated within 2 tiles
        if (npcs && world.tickCount >= (this._parkChatDoneTick || 0)) {
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || !(o._benchPropId > 0)) continue;
            if ((Math.abs(o.x - this.x) + Math.abs(o.y - this.y)) <= 2) {
              this._parkChatDoneTick = world.tickCount + 120;
              o._parkChatDoneTick = world.tickCount + 120;
              if (this.adjustTrust) this.adjustTrust(o.id, 0.04);
              if (o.adjustTrust) o.adjustTrust(this.id, 0.04);
              if (this.adjustPsyche) this.adjustPsyche(1.2, 'park_chat');
              if (o.adjustPsyche) o.adjustPsyche(1.2, 'park_chat');
              const bLine = PARK_BARKS_BENCH_CHAT[(this.id + o.id + world.day) % PARK_BARKS_BENCH_CHAT.length];
              this.say(bLine, 'social', false);
              break;
            }
          }
        }
        return true;
      }
      if (!this.moveToward(world, bx, by)) {
        releaseBench(240);
        return false;
      }
      this.action = 'Heading to rest on a bench';
      return true;
    }

    // 2. Claim an open unoccupied bench when tired or looking to unwind
    const props = world.playerProps;
    if ((this.energy < 80 || (this.fun ?? 65) < 72) && (!this.onCd || !this.onCd(Sim.CD.BENCH_REST, world.tickCount))) {
      let best = null;
      let bestD = 25;
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        if (!p || p.kind !== 'decor_bench' || !world.inBounds(p.x0, p.y0)) continue;
        const pt = world.grid[p.y0][p.x0];
        if (!pt || pt.onFire || pt.type !== T.DECOR_BENCH) continue;
        const d = Math.abs(p.x0 - this.x) + Math.abs(p.y0 - this.y);
        if (d >= bestD) continue;
        let occupied = false;
        if (npcs) {
          for (let j = 0; j < npcs.length; j++) {
            const o = npcs[j];
            if (!o || o === this || !o.alive || o.isOffMapOrOut(world)) continue;
            if (o._benchPropId === p.id || (o.x === p.x0 && o.y === p.y0)) {
              occupied = true;
              break;
            }
          }
        }
        if (occupied) continue;
        bestD = d;
        best = p;
      }
      if (best) {
        this._benchPropId = best.id;
        this._benchX = best.x0;
        this._benchY = best.y0;
        this._benchUntil = world.tickCount + 36 + ((this.id + world.tickCount) % 24);
        if (this.x === best.x0 && this.y === best.y0) {
          this.say(PARK_BARKS_BENCH[(this.id + world.day) % PARK_BARKS_BENCH.length], 'thought', false);
          this.action = 'Resting on a park bench';
          this._didStationaryWork = true;
          this.moveCooldown = 4;
          return true;
        }
        if (!this.moveToward(world, best.x0, best.y0)) {
          releaseBench(240);
          return false;
        }
        this.action = 'Heading to rest on a bench';
        return true;
      }
    }

    // 3. Occasionally pause to admire nearby fountains, statues, or flowerbeds
    if (!this.onCd || !this.onCd(Sim.CD.ADMIRE, world.tickCount)) {
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        if (!p) continue;
        const pk = p.kind;
        if (pk !== 'decor_fountain' && pk !== 'founders_statue' && pk !== 'decor_flower_bed' && pk !== 'flower_trough') continue;
        const d = Math.abs(p.x0 - this.x) + Math.abs(p.y0 - this.y);
        if (d > 4) continue;
        if (this.setCd) this.setCd(Sim.CD.ADMIRE, world.tickCount + 320);
        if (this.adjustPsyche) this.adjustPsyche(2.5, 'park_admire');
        if (this.adjustFun) this.adjustFun(3);
        this._didStationaryWork = true;
        this.moveCooldown = 8;
        if (pk === 'decor_fountain') {
          if ((this.coins || 0) >= 1 && ((this.id + world.day) % 3 === 0)) {
            this.coins -= 1;
            if (this.adjustPsyche) this.adjustPsyche(2, 'fountain_wish');
            this.action = 'Making a wish at the fountain';
            this.say(PARK_BARKS_FOUNTAIN_WISH[(this.id + world.day) % PARK_BARKS_FOUNTAIN_WISH.length], 'thought', false);
          } else {
            this.action = 'Admiring the fountain';
            this.say(PARK_BARKS_FOUNTAIN[(this.id + world.day) % PARK_BARKS_FOUNTAIN.length], 'thought', false);
          }
        } else if (pk === 'founders_statue') {
          this.action = 'Admiring the Founders Statue';
          this.say(PARK_BARKS_STATUE[(this.id + world.day) % PARK_BARKS_STATUE.length], 'thought', false);
        } else {
          this.action = 'Admiring the flowerbeds';
          this.say(PARK_BARKS_FLOWERS[(this.id + world.day) % PARK_BARKS_FLOWERS.length], 'thought', false);
        }
        return true;
      }
    }
    return false;
  },

  routeToEntertainmentProp(world, npcs, prop, kind) {
    if (!world || !prop || !kind) return false;
    const clearWalk = () => {
      this._funPropTargetId = 0;
      this._funPropTargetKind = '';
      this._funPropWalkUntil = 0;
    };
    const isWalkOpen = (tx, ty) => {
      if (!world.inBounds(tx, ty)) return false;
      const gt = world.grid[ty][tx];
      return Boolean(gt && !gt.onFire && gt.type.walkable && this.isPassableForPath(gt));
    };

    if (kind === 'archery') {
      let sx = prop.x0;
      let sy = prop.y0 + 1;
      const dists = [3, 4, 2, 1];
      for (let i = 0; i < dists.length; i++) {
        const cy = prop.y0 + dists[i];
        if (isWalkOpen(prop.x0, cy)) { sx = prop.x0; sy = cy; break; }
      }
      if (this.x === sx && this.y === sy) {
        return this.startEntertainmentSession(world, prop, 'archery', sx, sy, npcs);
      }
      if (this.moveToward(world, sx, sy)) {
        this._funPropTargetId = prop.id;
        this._funPropTargetKind = kind;
        this._funPropWalkUntil = Math.max(this._funPropWalkUntil || 0, world.tickCount + 85);
        this.action = 'Heading to Archery Butt';
        return true;
      }
      clearWalk();
      this.setCd(Sim.CD.FUN_PROP, world.tickCount + 45);
      return false;
    }

    if (kind === 'dice' || kind === 'hnefatafl' || kind === 'quoits' ||
        kind === 'firepit' || kind === 'sparring' || kind === 'maypole' || kind === 'bowling') {
      let spotX = -1;
      let spotY = -1;
      let bestSD = 999;
      for (let i = 0; i < 4; i++) {
        const tx = prop.x0 + DIRS_4[i][0];
        const ty = prop.y0 + DIRS_4[i][1];
        if (!isWalkOpen(tx, ty)) continue;
        let occ = false;
        if (npcs) {
          for (let j = 0; j < npcs.length; j++) {
            const o = npcs[j];
            if (o && o !== this && o.alive && !o.isOffMap && o.x === tx && o.y === ty) { occ = true; break; }
          }
        }
        if (occ) continue;
        const sd = Math.abs(tx - this.x) + Math.abs(ty - this.y);
        if (sd < bestSD) { bestSD = sd; spotX = tx; spotY = ty; }
      }
      if (spotX < 0) {
        clearWalk();
        return false;
      }
      if (this.x === spotX && this.y === spotY) {
        return this.startEntertainmentSession(world, prop, kind, spotX, spotY, npcs);
      }
      if (this.moveToward(world, spotX, spotY)) {
        this._funPropTargetId = prop.id;
        this._funPropTargetKind = kind;
        this._funPropWalkUntil = Math.max(this._funPropWalkUntil || 0, world.tickCount + 85);
        this.action = kind === 'hnefatafl' ? 'Heading to Hnefatafl Board'
          : (kind === 'firepit' ? 'Heading to Storyteller Firepit'
            : (kind === 'sparring' ? 'Heading to Sparring Dummy'
              : (kind === 'quoits' ? 'Heading to Quoits Pit'
                : (kind === 'maypole' ? 'Heading to Maypole'
                  : (kind === 'bowling' ? 'Heading to Bowling Lane' : 'Heading to dice table')))));
        return true;
      }
      clearWalk();
      this.setCd(Sim.CD.FUN_PROP, world.tickCount + 45);
      return false;
    }

    // Bard Stage: perform ON deck if free, else gather in front as bobbing listener
    const hasPerformer = prop.activeMode === 'bard' && (prop.activeUntilTick || 0) >= world.tickCount && (prop.activeNpcId || 0) > 0;
    if (!hasPerformer) {
      const sx = prop.x0;
      const sy = prop.y0;
      if (!isWalkOpen(sx, sy)) {
        clearWalk();
        return false;
      }
      if (this.x === sx && this.y === sy) {
        return this.startEntertainmentSession(world, prop, 'bard', sx, sy, npcs);
      }
      if (this.moveToward(world, sx, sy)) {
        this._funPropTargetId = prop.id;
        this._funPropTargetKind = kind;
        this._funPropWalkUntil = Math.max(this._funPropWalkUntil || 0, world.tickCount + 85);
        this.action = 'Heading to Bard Stage';
        return true;
      }
      clearWalk();
      this.setCd(Sim.CD.FUN_PROP, world.tickCount + 45);
      return false;
    }
    let listenX = -1;
    let listenY = -1;
    let bestLD = 999;
    for (let ly = prop.y0 + 1; ly <= prop.y0 + 2; ly++) {
      for (let lx = prop.x0 - 1; lx <= prop.x0 + 2; lx++) {
        if (!isWalkOpen(lx, ly)) continue;
        let occ = false;
        if (npcs) {
          for (let j = 0; j < npcs.length; j++) {
            const o = npcs[j];
            if (o && o !== this && o.alive && !o.isOffMap && o.x === lx && o.y === ly) { occ = true; break; }
          }
        }
        if (occ) continue;
        const ld = Math.abs(lx - this.x) + Math.abs(ly - this.y);
        if (ld < bestLD) { bestLD = ld; listenX = lx; listenY = ly; }
      }
    }
    if (listenX < 0) {
      clearWalk();
      return false;
    }
    if (this.x === listenX && this.y === listenY) {
      return this.startEntertainmentSession(world, prop, 'bard_listen', listenX, listenY, npcs);
    }
    if (this.moveToward(world, listenX, listenY)) {
      this._funPropTargetId = prop.id;
      this._funPropTargetKind = kind;
      this._funPropWalkUntil = Math.max(this._funPropWalkUntil || 0, world.tickCount + 85);
      this.action = 'Heading to Bard Stage';
      return true;
    }
    clearWalk();
    this.setCd(Sim.CD.FUN_PROP, world.tickCount + 45);
    return false;
  },

  stepCommittedFunPropWalk(world, npcs, log = null) {
    if (!world || !this._funPropTargetId) return false;
    const clearWalk = () => {
      this._funPropTargetId = 0;
      this._funPropTargetKind = '';
      this._funPropWalkUntil = 0;
    };
    const activeCommit = this.getActiveTaskCommit ? this.getActiveTaskCommit(world) : '';
    if (world.tickCount >= (this._funPropWalkUntil || 0) ||
        this.entPropId > 0 || this.inArenaBoutId > 0 ||
        this.hunger < 25 || this.warmth < 28 ||
        this.combatTargetId > 0 || (this.situation && this.situation.dangerNearby) ||
        this.inPillory || this.isImprisoned || this.isExiled || this.isCondemned ||
        activeCommit === 'build_hearth' || activeCommit === 'install_formulary_desk' ||
        (this.hasActiveWatchPriority && this.hasActiveWatchPriority(world))) {
      clearWalk();
      return false;
    }
    const prop = world.getPlayerPropById ? world.getPlayerPropById(this._funPropTargetId) : null;
    if (!prop || !this.canUseEntertainmentPropNow(world, prop)) {
      clearWalk();
      return false;
    }
    return this.routeToEntertainmentProp(world, npcs, prop, this._funPropTargetKind);
  },

  stepEntertainmentPropVisit(world, npcs, log = null, tavernOnly = false) {
    if (!world || this.onCd(Sim.CD.FUN_PROP, world.tickCount)) return false;
    if (this.entPropId > 0) return false;
    const props = world.playerProps;
    if (!props || props.length === 0) return false;
    const activeCommit = this.getActiveTaskCommit ? this.getActiveTaskCommit(world) : '';
    if (activeCommit === 'build_hearth' || activeCommit === 'install_formulary_desk' || activeCommit === 'stash_berries') return false;
    if (this.hasActiveWorkErrand && this.hasActiveWorkErrand(world) &&
        (this._errandDomain === 'home_furnish' || this._errandDomain === 'eureka_ledger')) {
      return false;
    }
    if (this.hasActiveWatchPriority && this.hasActiveWatchPriority(world)) return false;

    const isPrimaryShooter = this.calling === 'Hunter' || this.calling === 'Watchman';
    const isArcheryKeen = isPrimaryShooter || this.calling === 'Blacksmith' || this.geniusRole === 'Sleuth' ||
      this.hasTrait('brawler') || this.hasTrait('vengeful') || this.hasTrait('pathfinder') || this.hasTrait('inquisitor');
    const isMilitiaEligible = !isArcheryKeen && this.getStage() !== 'Child' && !this.hasTrait('pacifist') && (this.fun ?? 65) < 74;
    const curFun = this.fun ?? 65;
    if (curFun >= 78) return false;

    const sinceLast = world.tickCount - (this._lastFunPropTick ?? -9999);
    const hasBardTrait = this.hasTrait('festive') || this.hasTrait('silver_tongued') || this.hasTrait('gossip');
    const hasDiceTrait = this.hasTrait('covetous') || this.hasTrait('glutton') || this.hasTrait('slothful');
    const isRecluse = this.hasTrait('recluse');
    const isAscetic = this.hasTrait('ascetic');
    const isBrawler = this.hasTrait('brawler');
    const isNightOwl = this.hasTrait('night_owl');
    const isElder = this.getStage() === 'Elder';
    const isYouth = this.getStage() === 'Child';
    const isEntertainer = this.calling === 'Entertainer';

    // v3.3.0: Zero-alloc 10-nearest candidate perf guard so uncapped prop spam never degrades FPS
    let nearCount = 0;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (!p) continue;
      const pk = p.kind;
      if (pk !== 'bard_stage' && pk !== 'dice_table' && pk !== 'archery_butt' &&
          pk !== 'hnefatafl_table' && pk !== 'story_firepit' && pk !== 'sparring_dummy' &&
          pk !== 'quoits_pit' && pk !== 'maypole' && pk !== 'bowling_lane') continue;
      if (tavernOnly && !(world.isInsideTavern && world.isInsideTavern(p.x0, p.y0))) continue;
      if (!this.canUseEntertainmentPropNow(world, p)) continue;
      const pcx = p.cx !== undefined ? p.cx : p.x0;
      const pcy = p.cy !== undefined ? p.cy : p.y0;
      const d = Math.abs(pcx - this.x) + Math.abs(pcy - this.y);
      if (d > 36) continue;
      if (nearCount < 10) {
        let pos = nearCount;
        while (pos > 0 && _nearPropDist[pos - 1] > d) {
          _nearPropDist[pos] = _nearPropDist[pos - 1];
          _nearPropIdx[pos] = _nearPropIdx[pos - 1];
          pos--;
        }
        _nearPropDist[pos] = d;
        _nearPropIdx[pos] = i;
        nearCount++;
      } else if (d < _nearPropDist[9]) {
        let pos = 9;
        while (pos > 0 && _nearPropDist[pos - 1] > d) {
          _nearPropDist[pos] = _nearPropDist[pos - 1];
          _nearPropIdx[pos] = _nearPropIdx[pos - 1];
          pos--;
        }
        _nearPropDist[pos] = d;
        _nearPropIdx[pos] = i;
      }
    }
    world._lastFunPropScoredCount = nearCount;

    let bestProp = null;
    let bestKind = '';
    let bestScore = -1e9;

    for (let ni = 0; ni < nearCount; ni++) {
      const p = props[_nearPropIdx[ni]];
      if (!p) continue;
      let kind = '';
      if (p.kind === 'bard_stage') kind = 'bard';
      else if (p.kind === 'dice_table') kind = 'dice';
      else if (p.kind === 'archery_butt') kind = 'archery';
      else if (p.kind === 'hnefatafl_table') kind = 'hnefatafl';
      else if (p.kind === 'story_firepit') kind = 'firepit';
      else if (p.kind === 'sparring_dummy') kind = 'sparring';
      else if (p.kind === 'quoits_pit') kind = 'quoits';
      else if (p.kind === 'maypole') kind = 'maypole';
      else if (p.kind === 'bowling_lane') kind = 'bowling';
      else continue;

      const pcx = p.cx !== undefined ? p.cx : p.x0;
      const pcy = p.cy !== undefined ? p.cy : p.y0;
      const d = _nearPropDist[ni];

      let hasPerformer = false;
      let hasGameActive = false;
      const isTwoPlayerBoard = kind === 'dice' || kind === 'hnefatafl' || kind === 'quoits';
      if (isTwoPlayerBoard || kind === 'firepit' || kind === 'sparring' || kind === 'maypole' || kind === 'bowling') {
        if (kind === 'sparring' && this.hasTrait('pacifist')) continue;
        let openSeat = false;
        for (let sd = 0; sd < 4; sd++) {
          const sx = p.x0 + DIRS_4[sd][0];
          const sy = p.y0 + DIRS_4[sd][1];
          if (!world.inBounds(sx, sy)) continue;
          const st = world.grid[sy][sx];
          if (!st || st.onFire || !st.type.walkable || !this.isPassableForPath(st)) continue;
          let occ = false;
          if (npcs) {
            for (let nj = 0; nj < npcs.length; nj++) {
              const o = npcs[nj];
              if (o && o !== this && o.alive && !o.isOffMap && o.x === sx && o.y === sy) { occ = true; break; }
            }
          }
          if (!occ) { openSeat = true; break; }
        }
        if (!openSeat) continue;
        if (isTwoPlayerBoard) {
          hasGameActive = (p.activeMode === kind && (p.activeUntilTick || 0) >= world.tickCount &&
                           (p.activeNpcId || 0) > 0 && p.activeNpcId !== this.id);
        }
      } else if (kind === 'bard') {
        hasPerformer = (p.activeMode === 'bard' && (p.activeUntilTick || 0) >= world.tickCount &&
                        (p.activeNpcId || 0) > 0);
        if (hasPerformer) {
          let openListen = false;
          for (let ly = p.y0 + 1; ly <= p.y0 + 2 && !openListen; ly++) {
            for (let lx = p.x0 - 1; lx <= p.x0 + 2; lx++) {
              if (!world.inBounds(lx, ly)) continue;
              const lt = world.grid[ly][lx];
              if (!lt || lt.onFire || !lt.type.walkable || !this.isPassableForPath(lt)) continue;
              let occ = false;
              if (npcs) {
                for (let nj = 0; nj < npcs.length; nj++) {
                  const o = npcs[nj];
                  if (o && o !== this && o.alive && !o.isOffMap && o.x === lx && o.y === ly) { occ = true; break; }
                }
              }
              if (!occ) { openListen = true; break; }
            }
          }
          if (!openListen) continue;
        } else {
          const stTile = world.grid[p.y0][p.x0];
          if (!stTile || stTile.onFire || !stTile.type.walkable || !this.isPassableForPath(stTile)) continue;
        }
      } else {
        if (!isPrimaryShooter && !isArcheryKeen && !isMilitiaEligible) continue;
        if (!isPrimaryShooter && p.activeMode === 'archery' && (p.activeUntilTick || 0) >= world.tickCount) continue;
      }

      if (curFun >= 74 && !hasPerformer && !hasGameActive && !(kind === 'archery' && isPrimaryShooter)) {
        continue;
      }

      // v3.1.0: Recluses avoid crowded fun props, active performances & lively dice (allow quiet Hnefatafl!)
      if (isRecluse && kind !== 'hnefatafl') {
        if (hasPerformer || (kind === 'dice' && hasGameActive)) continue;
        if (npcs) {
          let nearbyPeers = 0;
          for (let nj = 0; nj < npcs.length; nj++) {
            const o = npcs[nj];
            if (!o || o === this || !o.alive || o.isOffMap || o.isSleeping) continue;
            if (Math.abs(o.x - pcx) + Math.abs(o.y - pcy) <= 3) {
              nearbyPeers++;
              if (nearbyPeers >= 2) break;
            }
          }
          if (nearbyPeers >= 2) continue;
        }
      }

      let score = p.funAura || (kind === 'bowling' ? 16 : (kind === 'maypole' ? 14 : (kind === 'bard' ? 12 : (kind === 'firepit' ? 11 : (kind === 'hnefatafl' ? 9 : (kind === 'dice' || kind === 'quoits' ? 8 : 6))))));
      score -= d * 0.45;
      if (d <= 1 && this._lastFunPropId !== p.id) score += 12;
      if (kind === 'bard' && hasPerformer) score += 12;
      if (isTwoPlayerBoard && hasGameActive) score += 12;

      if (sinceLast < 1400) {
        if (this._lastFunPropId === p.id) score -= 20;
        else if (this._lastFunPropKind === kind) score -= 14;
        else if (this._lastFunPropKind) score += 6;
      }
      if (this._prevFunPropKind === kind && sinceLast < 2200) score -= 5;

      if (kind === 'bard') {
        if (this.hasTrait('festive')) score += 10;
        if (this.hasTrait('silver_tongued')) score += 9;
        if (this.hasTrait('gossip')) score += 8;
        if (this.calling === 'Hearth Priest' || this.calling === 'Tavernkeep' || isEntertainer) score += 8;
        if (this.dna && this.dna.sociability > 0.6) score += 4;
        if (isRecluse) score -= 6;
        if (!hasBardTrait && !isRecluse) score += 1;
      } else if (kind === 'dice') {
        if (this.hasTrait('covetous')) score += 10;
        if (this.hasTrait('glutton')) score += 9;
        if (this.hasTrait('slothful')) score += 6;
        if (this.isCommonfolk) score += 7;
        if (this.calling === 'Drifter') score += 6;
        if (isBrawler) score += 4;
        if (isAscetic) score -= 5;
        if (!hasDiceTrait && !isAscetic) score += 0.5;
      } else if (kind === 'hnefatafl') {
        if (this.hasTrait('stoic')) score += 11;
        if (isRecluse) score += 10;
        if (this.hasTrait('inquisitor')) score += 10;
        if (this.geniusRole === 'Alchemist') score += 12;
        if (this.geniusRole === 'Sleuth') score += 8;
      } else if (kind === 'firepit') {
        if (isNightOwl) score += 12;
        if (world.season === 'Winter') score += 12;
        if (isElder) score += 6;
        if (isEntertainer) score += 8;
        if ((this.warmth ?? 80) < 60) score += 8;
      } else if (kind === 'sparring') {
        if (this.calling === 'Watchman') score += 12;
        if (this.calling === 'Hunter') score += 11;
        if (isBrawler) score += 12;
        if (this.hasTrait('vengeful')) score += 6;
      } else if (kind === 'quoits') {
        if (this.isCommonfolk) score += 10;
        if (isElder) score += 11;
        if (this.calling === 'Villager') score += 6;
      } else if (kind === 'maypole') {
        if (this.hasTrait('festive')) score += 14;
        if (isYouth) score += 10;
        if (isEntertainer) score += 14;
        if (world.season === 'Spring' || world.season === 'Summer') score += 5;
      } else if (kind === 'bowling') {
        if (this.specialGuestId === 'nicole_bellis') score += 16;
        if (isBrawler || this.calling === 'Tavernkeep' || this.isCommonfolk) score += 8;
      } else {
        if (isPrimaryShooter) score += 12;
        else if (isArcheryKeen) score += 6;
        else if (isMilitiaEligible) score -= 4;
      }

      if ((world.tickCount - (p.lastUsedTick ?? -9999)) > 350) score += 3;
      score += ((this.id * 31 + p.id * 17 + (world.day || 1) * 7) % 5) * 0.25;

      if (score > bestScore) {
        bestScore = score;
        bestProp = p;
        bestKind = kind;
      }
    }

    if (!bestProp || bestScore <= -14) return false;
    return this.routeToEntertainmentProp(world, npcs, bestProp, bestKind);
  },

  // v3.3.0: Entertainer calling daily routine (Plaza day, Mead Hall evening/rain/winter, audience morale boost)
  stepEntertainerDuty(world, npcs, log = null) {
    if (!world || this.calling !== 'Entertainer' || this.isOffMapOrOut(world) || this.isExiled || this.isImprisoned) return false;
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcs || world._npcsRef || [];
    const indoorPref = world.hour >= 17.5 || world.weather === 'Rain' || world.weather === 'Snow' || world.season === 'Winter';
    const hasTavern = Boolean(world.tavern && world.tavern.exists);

    let destX = -1;
    let destY = -1;
    let placeLabel = 'Town Plaza';

    if (indoorPref && hasTavern) {
      const tv = world.tavern;
      placeLabel = 'Mead Hall';
      if (world.playerProps) {
        for (let i = 0; i < world.playerProps.length; i++) {
          const pp = world.playerProps[i];
          if (pp && pp.kind === 'bard_stage' && world.isInsideTavern && world.isInsideTavern(pp.x0, pp.y0)) {
            destX = pp.x0; destY = pp.y0; break;
          }
        }
      }
      if (destX < 0) {
        const cx = tv.x0 + (tv.w >> 1);
        const cy = tv.y0 + (tv.h >> 1);
        if (world.inBounds(cx, cy) && world.grid[cy][cx].type.walkable && !world.grid[cy][cx].onFire) {
          destX = cx; destY = cy;
        }
      }
    } else if (indoorPref && (world.weather === 'Rain' || world.weather === 'Snow')) {
      return false; // Let shelter logic protect Entertainer if no Mead Hall exists yet
    } else {
      if (world.hour < 7.5 || world.hour >= 22.5) return false;
      const mp = world.townMootPoint;
      const anchorX = (mp && mp.x > 0) ? mp.x : (world.spawnAnchorX || (world.w >> 1));
      const anchorY = (mp && mp.y > 0) ? mp.y : (world.spawnAnchorY || (world.h >> 1));
      if (world.playerProps) {
        let bestD = 26;
        for (let i = 0; i < world.playerProps.length; i++) {
          const pp = world.playerProps[i];
          if (!pp) continue;
          const isPerfProp = pp.kind === 'bard_stage' || pp.kind === 'maypole' || (indoorPref && pp.kind === 'story_firepit');
          if (!isPerfProp) continue;
          if (world.isTileUnlocked && !world.isTileUnlocked(pp.x0, pp.y0)) continue;
          const d = Math.abs(pp.x0 - anchorX) + Math.abs(pp.y0 - anchorY);
          if (d < bestD) {
            if (pp.kind === 'bard_stage') {
              destX = pp.x0; destY = pp.y0; bestD = d;
            } else if (world.inBounds(pp.x0, pp.y0 + 1) && world.grid[pp.y0 + 1][pp.x0].type.walkable) {
              destX = pp.x0; destY = pp.y0 + 1; bestD = d;
            }
          }
        }
      }
      if (destX < 0 && world._marketStalls && world._marketStalls.length > 0) {
        const ms = world._marketStalls[0];
        if (ms && world.inBounds(ms.x, ms.y + 1) && world.grid[ms.y + 1][ms.x].type.walkable) {
          destX = ms.x; destY = ms.y + 1;
        }
      }
      if (destX < 0) {
        for (let r = 0; r <= 3 && destX < 0; r++) {
          for (let dy = -r; dy <= r && destX < 0; dy++) {
            for (let dx = -r; dx <= r && destX < 0; dx++) {
              const tx = anchorX + dx;
              const ty = anchorY + dy;
              if (!world.inBounds(tx, ty)) continue;
              const gt = world.grid[ty][tx];
              if (gt && !gt.onFire && gt.type.walkable && this.isPassableForPath(gt)) {
                destX = tx; destY = ty;
              }
            }
          }
        }
      }
    }
    if (destX < 0) return false;

    const d = Math.abs(destX - this.x) + Math.abs(destY - this.y);
    if (d <= 1) {
      const modeIdx = Math.floor((world.tickCount + this.id * 11) / 36) % 3;
      const mode = modeIdx === 0 ? 'busking' : (modeIdx === 1 ? 'juggling' : 'dancing');
      this._entPerfMode = mode;
      this._entPerfTick = world.tickCount;
      this._entPerfX = this.x;
      this._entPerfY = this.y;
      this.action = mode === 'busking'
        ? `Busking in the ${placeLabel}`
        : (mode === 'juggling' ? `Juggling in the ${placeLabel}` : `Dancing in the ${placeLabel}`);
      this._didStationaryWork = true;
      this.moveCooldown = 4;
      if (this.thoughtCooldown <= 0 && (world.tickCount % 60 === 0) && this.say) {
        this.say(mode === 'busking' ? 'A tune for weary hands!' : (mode === 'juggling' ? 'Watch the pins—don\'t blink!' : 'Step lively, Illmanor!'), 'social', false);
      }
      if (world.tickCount % 6 === 0) {
        const myRoom = world.grid[this.y][this.x].roomId;
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (!o || o === this || !o.alive || o.isOffMapOrOut(world) || o.isSleeping || o.isImprisoned) continue;
          const sameTavern = placeLabel === 'Mead Hall' && myRoom > 0 && world.grid[o.y] && world.grid[o.y][o.x] && world.grid[o.y][o.x].roomId === myRoom;
          const od = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
          if (sameTavern || od <= 6) {
            if (o.adjustFun) o.adjustFun(1.6);
            if (o.adjustPsyche) o.adjustPsyche(0.8, 'entertainer');
            if (sameTavern && (o.intoxication || 0) > 0) o.intoxication = Math.max(0, o.intoxication - 0.04);
          }
        }
      }
      return true;
    }
    if (this.moveToward(world, destX, destY)) {
      this.action = `Heading to perform in ${placeLabel}`;
      return true;
    }
    return false;
  },

  stepWatchEntertainer(world, npcs, log = null) {
    if (!world || this.calling === 'Entertainer' || this.hasTrait('recluse')) return false;
    const roster = npcs || this._npcs || world._npcsRef || [];
    if ((this._entWatchUntil || 0) > world.tickCount && this._entWatchTargetId > 0) {
      let ent = null;
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (o && o.id === this._entWatchTargetId && o.alive && (world.tickCount - (o._entPerfTick || -9999)) <= 12) {
          ent = o; break;
        }
      }
      if (!ent) { this._entWatchUntil = 0; this._entWatchTargetId = 0; return false; }
      const d = Math.abs(ent.x - this.x) + Math.abs(ent.y - this.y);
      if (d <= 3) {
        if (this.adjustFun) this.adjustFun(0.55);
        if (this.adjustPsyche) this.adjustPsyche(0.25, 'entertainer');
        this.facingX = Math.sign(ent.x - this.x);
        this.facingY = Math.sign(ent.y - this.y);
        this.action = 'Watching Entertainer perform';
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      if (this.moveToward(world, ent.x, ent.y)) {
        this.action = 'Walking over to watch Entertainer';
        return true;
      }
      this._entWatchUntil = 0;
      this._entWatchTargetId = 0;
      return false;
    }
    if (world.tickCount < (this._entWatchCdUntil || 0) || (this.fun ?? 65) >= 78) return false;
    for (let i = 0; i < roster.length; i++) {
      const ent = roster[i];
      if (!ent || ent === this || !ent.alive || ent.calling !== 'Entertainer') continue;
      if ((world.tickCount - (ent._entPerfTick || -9999)) > 8) continue;
      const d = Math.abs(ent.x - this.x) + Math.abs(ent.y - this.y);
      if (d > 12) continue;
      this._entWatchTargetId = ent.id;
      this._entWatchUntil = world.tickCount + 24;
      this._entWatchCdUntil = world.tickCount + 260;
      if (d <= 3) {
        this.action = 'Watching Entertainer perform';
        if (this.adjustFun) this.adjustFun(0.55);
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        return true;
      }
      if (this.moveToward(world, ent.x, ent.y)) {
        this.action = 'Walking over to watch Entertainer';
        return true;
      }
    }
    return false;
  },

  stepPlazaLandmarkSocial(world, npcs, log = null) {
    if (!world || (this.onCd && this.onCd(Sim.CD.ADMIRE, world.tickCount))) return false;
    const isBoardUser = this.hasTrait('gossip') || this.hasTrait('inquisitor') || this.geniusRole === 'Sleuth';
    if (isBoardUser && world._noticeBoards && world._noticeBoards.length > 0) {
      const nb = world._noticeBoards[0];
      if (nb && Math.abs(nb.x - this.x) + Math.abs(nb.y - this.y) <= 14) {
        if (Math.abs(nb.x - this.x) + Math.abs(nb.y - this.y) <= 2) {
          if (this.setCd) this.setCd(Sim.CD.ADMIRE, world.tickCount + 300);
          if (this.adjustFun) this.adjustFun(4);
          if (this.adjustPsyche) this.adjustPsyche(2, 'notice_board');
          this.action = 'Reading Town Notice Board';
          this._didStationaryWork = true;
          this.moveCooldown = 6;
          return true;
        }
        if (this.moveAdjacentTo(world, nb.x, nb.y)) {
          this.action = 'Heading to Town Notice Board';
          return true;
        }
      }
    }
    const isMarketUser = this.calling === 'Provisioner' || Boolean(this.isCommonfolk);
    if (isMarketUser && world._marketStalls && world._marketStalls.length > 0) {
      const ms = world._marketStalls[this.id % world._marketStalls.length];
      if (ms && Math.abs(ms.x - this.x) + Math.abs(ms.y - this.y) <= 14) {
        if (Math.abs(ms.x - this.x) + Math.abs(ms.y - this.y) <= 2) {
          if (this.setCd) this.setCd(Sim.CD.ADMIRE, world.tickCount + 320);
          if (this.adjustFun) this.adjustFun(4);
          if (this.adjustPsyche) this.adjustPsyche(2, 'market_stall');
          this.action = 'Chatting at the Market Stall';
          this._didStationaryWork = true;
          this.moveCooldown = 6;
          return true;
        }
        if (this.moveAdjacentTo(world, ms.x, ms.y)) {
          this.action = 'Heading to Market Stall';
          return true;
        }
      }
    }
    return false;
  },

  stepFestiveDecorating(world, npcs, log = null) {
    if (!world || !this.hasTrait || !this.hasTrait('festive')) return false;
    if (this.isExiled || this.isImprisoned || this.inPillory || this.inLodging || this.inArenaBoutId > 0) return false;
    const clearFestive = () => {
      this._festiveMode = '';
      this._festiveKind = '';
      this._festiveTx = -1;
      this._festiveTy = -1;
      if (this.clearActivityLock) this.clearActivityLock('festive_decor');
    };
    const lockedFestive = this._actLockDomain === 'festive_decor' &&
      world.tickCount < (this._actLockUntil || 0) &&
      this._festiveTx >= 0 && this._festiveTy >= 0;
    const minHunger = lockedFestive ? 30 : 42;
    const minWarmth = lockedFestive ? 30 : 40;
    if (this.hunger < minHunger || this.warmth < minWarmth) {
      if (lockedFestive) clearFestive();
      return false;
    }
    if (!lockedFestive && this.onCd(Sim.CD.FESTIVE, world.tickCount)) return false;

    const list = world.seasonalDecor || [];
    const isFestivalNow = !world.isCurrentSeasonFestival || world.isCurrentSeasonFestival();
    let oldDec = null;
    let oldD = 9999;
    let curSeasonCount = 0;
    for (let i = 0; i < list.length; i++) {
      const dec = list[i];
      if (!dec) continue;
      if (dec.season === world.season) {
        curSeasonCount++;
        continue;
      }
      const d = Math.abs(dec.x - this.x) + Math.abs(dec.y - this.y);
      if (d < oldD) { oldD = d; oldDec = dec; }
    }
    const cap = world.getSeasonalDecorCap ? world.getSeasonalDecorCap() : 16;

    // Committed [festive] task: continue walking straight to locked target without re-scanning
    if (lockedFestive) {
      const tx = this._festiveTx;
      const ty = this._festiveTy;
      const chebD = Math.max(Math.abs(tx - this.x), Math.abs(ty - this.y));
      if (this._festiveMode === 'remove') {
        const decAt = world.getSeasonalDecorAt ? world.getSeasonalDecorAt(tx, ty) : null;
        if (!decAt || decAt.season === world.season) {
          clearFestive();
        } else {
          if (chebD <= 1) {
            world.removeSeasonalDecorAt(tx, ty);
            this.action = "Packing away old season's decorations";
            this._didStationaryWork = true;
            this.moveCooldown = 4;
            this.setCd(Sim.CD.FESTIVE, world.tickCount + 35);
            clearFestive();
            return true;
          }
          if (this.moveAdjacentTo(world, tx, ty) || this.moveToward(world, tx, ty)) {
            this.action = "Packing away old season's decorations";
            return true;
          }
          this.setCd(Sim.CD.FESTIVE, world.tickCount + 60);
          clearFestive();
          return false;
        }
      } else if (this._festiveMode === 'place') {
        const canPlaceLocked = isFestivalNow && curSeasonCount < cap && this._festiveKind &&
          (!world.canPlaceSeasonalDecorAt || world.canPlaceSeasonalDecorAt(tx, ty, this._festiveKind, npcs));
        if (!canPlaceLocked) {
          clearFestive();
        } else {
          if (chebD <= 1) {
            if (world.placeSeasonalDecor(this._festiveKind, tx, ty, this, log)) {
              if (this.adjustFun) this.adjustFun(10);
              this.action = 'Hanging seasonal decorations [Festive]';
              this._didStationaryWork = true;
              this.moveCooldown = 4;
              this.setCd(Sim.CD.FESTIVE, world.tickCount + 75);
              clearFestive();
              return true;
            }
            this.setCd(Sim.CD.FESTIVE, world.tickCount + 55);
            clearFestive();
            return false;
          }
          if (this.moveAdjacentTo(world, tx, ty) || this.moveToward(world, tx, ty)) {
            this.action = 'Hanging seasonal decorations [Festive]';
            return true;
          }
          this.setCd(Sim.CD.FESTIVE, world.tickCount + 55);
          clearFestive();
          return false;
        }
      } else {
        clearFestive();
      }
    }

    // Phase A: Pack away outdated last-season holiday decor (NEVER touches playerProps!)
    if (oldDec) {
      const chebD = Math.max(Math.abs(oldDec.x - this.x), Math.abs(oldDec.y - this.y));
      if (chebD <= 1) {
        world.removeSeasonalDecorAt(oldDec.x, oldDec.y);
        this.action = "Packing away old season's decorations";
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        this.setCd(Sim.CD.FESTIVE, world.tickCount + 35);
        clearFestive();
        return true;
      }
      if (this.moveAdjacentTo(world, oldDec.x, oldDec.y) || this.moveToward(world, oldDec.x, oldDec.y)) {
        this._festiveMode = 'remove';
        this._festiveKind = oldDec.kind || '';
        this._festiveTx = oldDec.x;
        this._festiveTy = oldDec.y;
        if (this.setActivityLock) this.setActivityLock('festive_decor', world.tickCount + 55, oldDec.x, oldDec.y, 'festive_decor');
        this.action = "Packing away old season's decorations";
        return true;
      }
      this.setCd(Sim.CD.FESTIVE, world.tickCount + 60);
      clearFestive();
      return false;
    }

    // Phase B: Put up current-season holiday decor ONLY during scheduled festival seasons
    if (!isFestivalNow) return false;
    if (curSeasonCount >= cap || !world.findSeasonalDecorSpot) return false;
    const spot = world.findSeasonalDecorSpot(world.season, this.x, this.y, npcs);
    if (!spot) {
      this.setCd(Sim.CD.FESTIVE, world.tickCount + 90);
      return false;
    }
    const chebD = Math.max(Math.abs(spot.x - this.x), Math.abs(spot.y - this.y));
    if (chebD <= 1) {
      if (world.placeSeasonalDecor(spot.kind, spot.x, spot.y, this, log)) {
        if (this.adjustFun) this.adjustFun(10);
        this.action = 'Hanging seasonal decorations [Festive]';
        this._didStationaryWork = true;
        this.moveCooldown = 4;
        this.setCd(Sim.CD.FESTIVE, world.tickCount + 75);
        clearFestive();
        return true;
      }
      this.setCd(Sim.CD.FESTIVE, world.tickCount + 55);
      clearFestive();
      return false;
    }
    if (this.moveAdjacentTo(world, spot.x, spot.y) || this.moveToward(world, spot.x, spot.y)) {
      this._festiveMode = 'place';
      this._festiveKind = spot.kind || '';
      this._festiveTx = spot.x;
      this._festiveTy = spot.y;
      if (this.setActivityLock) this.setActivityLock('festive_decor', world.tickCount + 55, spot.x, spot.y, 'festive_decor');
      this.action = 'Hanging seasonal decorations [Festive]';
      return true;
    }
    this.setCd(Sim.CD.FESTIVE, world.tickCount + 55);
    clearFestive();
    return false;
  },

  // --- v2.8.18: PLAYER-TRIGGERED SHINY COIN PICKUP & DECREE NUDGES ---

  stepDroppedCoinSeek(world, npcs, log = null) {
    if (!world || !world.droppedCoins || (world._activeDroppedCoinCount || 0) <= 0) return false;
    let bestCoin = null;
    let bestDist = 19;
    for (let i = 0; i < world.droppedCoins.length; i++) {
      const c = world.droppedCoins[i];
      if (!c || !c.active) continue;
      const d = Math.abs(c.x - this.x) + Math.abs(c.y - this.y);
      if (d < bestDist) {
        bestDist = d;
        bestCoin = c;
      }
    }
    if (!bestCoin) return false;
    if (bestDist <= 1) {
      bestCoin.active = false;
      bestCoin.claimedById = this.id;
      world._activeDroppedCoinCount = Math.max(0, (world._activeDroppedCoinCount || 0) - 1);
      this.coins = (this.coins || 0) + 1;
      const pickBarks = ['Ooh, a shiny coin!', 'Finders keepers!', 'Lucky day!', "Don't mind if I do."];
      if (this.say) this.say(pickBarks[((world.tickCount + this.id) >>> 0) % pickBarks.length], 'happy', true);
      if (Sim.Renderer && Sim.Renderer.spawnFloatingLabel) {
        Sim.Renderer.spawnFloatingLabel(bestCoin.x + 0.5, bestCoin.y - 0.1, '+1c', '#fde047', 1000);
      }
      // Deterministic scuffle check if another greedy/brawler/rival villager is right on the coin
      const roster = npcs || this._npcs || [];
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || !o.alive || o === this || o.isOffMap || o.isExiled || o.isImprisoned || o.inPillory) continue;
        if (o.getStage && o.getStage() === 'Child') continue;
        if (Math.abs(o.x - bestCoin.x) + Math.abs(o.y - bestCoin.y) > 2) continue;
        const myTr = this.getTrust ? this.getTrust(o.id) : 0;
        const oTr = o.getTrust ? o.getTrust(this.id) : 0;
        const contested = (this.hasTrait && (this.hasTrait('covetous') || this.hasTrait('brawler'))) ||
          (o.hasTrait && (o.hasTrait('covetous') || o.hasTrait('brawler'))) ||
          myTr < -0.15 || oTr < -0.15;
        if (!contested) continue;
        if (this.adjustTrust) this.adjustTrust(o.id, -0.18);
        if (o.adjustTrust) o.adjustTrust(this.id, -0.18);
        if (o.say) o.say('I saw it first!', 'alarm', true);
        if (this.say) this.say("Drop it, that's mine!", 'alarm', true);
        const startBrawl = (this.hasTrait && (this.hasTrait('brawler') || this.hasTrait('vengeful') || this.hasTrait('bloodthirsty'))) ||
          (o.hasTrait && (o.hasTrait('brawler') || o.hasTrait('vengeful') || o.hasTrait('bloodthirsty'))) ||
          myTr < -0.35 || oTr < -0.35;
        if (startBrawl) {
          this.combatTargetId = o.id;
          this.combatTimer = 35;
          this.combatLethal = false;
          o.combatTargetId = this.id;
          o.combatTimer = 35;
          o.combatLethal = false;
          const emitLog = (typeof log === 'function') ? log : world.log;
          if (emitLog) {
            emitLog(`COIN SCUFFLE! ${this.name} and ${o.name} came to blows over a shiny coin!`, 'drama', { pos: [bestCoin.x, bestCoin.y], npcId: this.id });
          }
        }
        break;
      }
      this.action = 'Picked up a shiny coin!';
      this._didStationaryWork = true;
      this.moveCooldown = 2;
      return true;
    }
    if (this.moveToward(world, bestCoin.x, bestCoin.y)) {
      this.action = 'Chasing a shiny coin!';
      return true;
    }
    return false;
  },

  stepPlayerDecreeNudge(world, npcs, log = null) {
    if (!world || !world.playerDecrees) return false;
    const d = world.playerDecrees;
    const now = world.tickCount || 0;
    if (now < (d.tavernRoundUntil || 0)) {
      if (this._lastTavernRoundTick !== d.tavernRoundUntil) {
        if (world.tavern && world.tavernEstateId > 0) {
          if (world.isInsideTavern && world.isInsideTavern(this.x, this.y)) {
            this._lastTavernRoundTick = d.tavernRoundUntil;
            this.mood = 'Content';
            if (this.adjustPsyche) this.adjustPsyche(6, 'personal');
            if (this.say) this.say('Cheers to whoever bought this round!', 'happy', true);
            this.action = 'Enjoying free round at Tavern';
            return true;
          }
          if (this.stepTavernPatronage && this.stepTavernPatronage(world, npcs, log)) return true;
        } else {
          const vc = (world.getVillageCenter && world.getVillageCenter()) || { x: Math.floor(world.w / 2), y: Math.floor(world.h / 2) };
          if (Math.abs(this.x - vc.x) + Math.abs(this.y - vc.y) <= 3) {
            this._lastTavernRoundTick = d.tavernRoundUntil;
            if (this.adjustPsyche) this.adjustPsyche(5, 'personal');
            this.mood = 'Content';
            if (this.say) this.say('Free ale in the square! Best day ever.', 'happy', true);
            this.action = 'Toasting in the square';
            return true;
          }
          if (this.moveToward(world, vc.x, vc.y)) {
            this.action = 'Heading to free ale round';
            return true;
          }
        }
      }
    }
    if (now < (d.plazaBellUntil || 0) && world.inBounds(d.plazaBellX, d.plazaBellY)) {
      const dist = Math.abs(this.x - d.plazaBellX) + Math.abs(this.y - d.plazaBellY);
      if (dist <= 3) {
        if (this._lastPlazaBellTick !== d.plazaBellUntil) {
          this._lastPlazaBellTick = d.plazaBellUntil;
          const roster = npcs || this._npcs || [];
          for (let i = 0; i < roster.length; i++) {
            const o = roster[i];
            if (!o || !o.alive || o === this) continue;
            if (Math.abs(o.x - this.x) + Math.abs(o.y - this.y) <= 2 && this.getTrust && this.getTrust(o.id) < -0.20) {
              if (this.say) this.say("Oh, great. You're here too.", 'thought', true);
              break;
            }
          }
        }
        this.action = 'Gathering at the Plaza';
        this.moveCooldown = 4;
        return true;
      }
      if (this.moveToward(world, d.plazaBellX, d.plazaBellY)) {
        this.action = 'Gathering at the Plaza';
        return true;
      }
    }
    return false;
  },

  // v3.2.0: Villager-to-Hunter crop-raid complaints & neglect-window tracking
  stepCropRaidComplaint(world, npcs, log = null) {
    if (!world || !world._cropPlots || world._cropPlots.length === 0) return false;
    if (this.calling === 'Hunter' || this.isOffMapOrOut(world) || this.isImprisoned || this.isExiled) return false;
    if (this.getStage() === 'Child') return false;
    const T = Sim.CONFIG.TILES;
    const roster = npcs || this._npcs || world._npcsRef || [];
    const now = world.tickCount | 0;

    const findNearestAwakeHunter = () => {
      let bestH = null;
      let bestD = 99999;
      for (let i = 0; i < roster.length; i++) {
        const o = roster[i];
        if (!o || o === this || !o.alive || o.calling !== 'Hunter') continue;
        if (o.isOffMapOrOut(world) || o.isImprisoned || o.isExiled || o.isSleeping) continue;
        const d = Math.abs(o.x - this.x) + Math.abs(o.y - this.y);
        if (d < bestD) {
          bestD = d;
          bestH = o;
        }
      }
      return bestH;
    };

    // 1. Continue walking toward a Hunter to lodge an active spotted crop-raid complaint
    if ((this._cropComplaintUntil || 0) > now && this._cropComplaintPlotX >= 0) {
      let hunter = null;
      if (this._cropComplaintHunterId > 0) {
        for (let i = 0; i < roster.length; i++) {
          const o = roster[i];
          if (o && o.id === this._cropComplaintHunterId && o.alive && o.calling === 'Hunter' &&
              !o.isOffMapOrOut(world) && !o.isImprisoned && !o.isExiled && !o.isSleeping) {
            hunter = o;
            break;
          }
        }
      }
      if (!hunter) hunter = findNearestAwakeHunter();
      const an = this._cropComplaintAnimalId > 0 && world.getWildlifeById
        ? world.getWildlifeById(this._cropComplaintAnimalId) : null;
      if (hunter) {
        const hd = Math.abs(hunter.x - this.x) + Math.abs(hunter.y - this.y);
        if (hd <= 4) {
          if (world.lodgeCropRaidComplaint) {
            world.lodgeCropRaidComplaint(this, hunter, an, this._cropComplaintPlotX, this._cropComplaintPlotY, this._cropComplaintKind, log);
          }
          this._cropComplaintUntil = 0;
          this._cropComplaintHunterId = 0;
          this._cropComplaintCdUntil = now + 360;
          this.action = 'Reported crop raid to Hunter';
          return true;
        }
        if (this.moveToward(world, hunter.x, hunter.y)) {
          this._cropComplaintHunterId = hunter.id;
          this.action = 'Reporting crop raid to Hunter';
          return true;
        }
      }
      if (world.lodgeCropRaidComplaint) {
        world.lodgeCropRaidComplaint(this, null, an, this._cropComplaintPlotX, this._cropComplaintPlotY, this._cropComplaintKind, log);
      }
      this._cropComplaintUntil = 0;
      this._cropComplaintHunterId = 0;
      this._cropComplaintCdUntil = now + 360;
      return false;
    }

    // 2. Scan nearby active raids & recently grazed crop plots
    if (now < (this._cropComplaintCdUntil || 0)) return false;
    if (((now + this.id) % 5) !== 0 && !this._forceCropComplaintScan) return false;

    const scanRad = (this.geniusRole === 'Cultivator' || this.calling === 'Grove Tender') ? 10 : 6;
    let foundPlotX = -1;
    let foundPlotY = -1;
    let foundAnimal = null;
    let foundKind = 'deer';

    // Prefer spotting a live offending animal near/on a crop plot
    if (world.wildlife) {
      for (let wi = 0; wi < world.wildlife.length; wi++) {
        const an = world.wildlife[wi];
        if (!an || !an.active) continue;
        const dMe = Math.abs(an.x - this.x) + Math.abs(an.y - this.y);
        if (dMe > scanRad) continue;
        const onPlot = world.inBounds(an.x, an.y) && world.grid[an.y][an.x].type === T.CROP_PLOT;
        const recentlyRaided = (now - (an.lastRaidedTick || -9999)) <= 100 && an.lastRaidedX >= 0;
        const raidingNow = an.state === 'raiding' && an.raidTargetKind === 'crop';
        if (onPlot || raidingNow || recentlyRaided) {
          foundAnimal = an;
          foundKind = an.kind || 'deer';
          if (onPlot) {
            foundPlotX = an.x;
            foundPlotY = an.y;
          } else if (recentlyRaided) {
            foundPlotX = an.lastRaidedX;
            foundPlotY = an.lastRaidedY;
          } else {
            foundPlotX = an.raidTargetX >= 0 ? an.raidTargetX : an.x;
            foundPlotY = an.raidTargetY >= 0 ? an.raidTargetY : an.y;
          }
          break;
        }
      }
    }

    // Fallback: discover a recently grazed crop plot tile
    if (foundPlotX < 0) {
      const cropReg = world._cropPlots;
      for (let ci = 0; ci < cropReg.length; ci++) {
        const cp = cropReg[ci];
        if (!cp || !world.inBounds(cp.x, cp.y)) continue;
        if (Math.abs(cp.x - this.x) + Math.abs(cp.y - this.y) > scanRad) continue;
        const ct = world.grid[cp.y][cp.x];
        if (!ct || ct.type !== T.CROP_PLOT) continue;
        if ((ct.lastGrazedTick || -9999) <= 0 || (now - ct.lastGrazedTick) > 420) continue;
        if ((now - (ct.lastGrazedComplainedTick || -9999)) < 420) continue;
        foundPlotX = cp.x;
        foundPlotY = cp.y;
        foundKind = ct.lastGrazedKind || 'deer';
        foundAnimal = (ct.lastGrazedByAnimalId > 0 && world.getWildlifeById)
          ? world.getWildlifeById(ct.lastGrazedByAnimalId) : null;
        break;
      }
    }

    if (foundPlotX < 0) return false;

    // Skip if an unresolved complaint already covers this plot
    if (world.hunterComplaints) {
      for (let i = 0; i < world.hunterComplaints.length; i++) {
        const c = world.hunterComplaints[i];
        if (!c || c.resolved || now >= c.expiresTick) continue;
        if (Math.abs(c.plotX - foundPlotX) + Math.abs(c.plotY - foundPlotY) <= 4) return false;
      }
    }

    const hunter = findNearestAwakeHunter();
    if (!hunter) {
      if (world.lodgeCropRaidComplaint) {
        world.lodgeCropRaidComplaint(this, null, foundAnimal, foundPlotX, foundPlotY, foundKind, log);
      }
      this._cropComplaintCdUntil = now + 360;
      return false;
    }

    const hd = Math.abs(hunter.x - this.x) + Math.abs(hunter.y - this.y);
    if (hd <= 4) {
      if (world.lodgeCropRaidComplaint) {
        world.lodgeCropRaidComplaint(this, hunter, foundAnimal, foundPlotX, foundPlotY, foundKind, log);
      }
      this._cropComplaintCdUntil = now + 360;
      this.action = 'Reported crop raid to Hunter';
      return true;
    }

    this._cropComplaintAnimalId = (foundAnimal && foundAnimal.active) ? (foundAnimal.id | 0) : 0;
    this._cropComplaintPlotX = foundPlotX | 0;
    this._cropComplaintPlotY = foundPlotY | 0;
    this._cropComplaintKind = foundKind;
    this._cropComplaintHunterId = hunter.id | 0;
    this._cropComplaintUntil = now + 140;
    if (this.moveToward(world, hunter.x, hunter.y)) {
      this.action = 'Reporting crop raid to Hunter';
      return true;
    }
    if (world.lodgeCropRaidComplaint) {
      world.lodgeCropRaidComplaint(this, null, foundAnimal, foundPlotX, foundPlotY, foundKind, log);
    }
    this._cropComplaintUntil = 0;
    this._cropComplaintCdUntil = now + 360;
    return false;
  },

  // v3.4.0: Walk to active Sector Office Caucus and cast ballot (skips if in critical danger!)
  stepSectorCaucusAttendance(world, npcs, log = null) {
    if (!world || !world.sectorCaucuses || !world.isNpcEligibleForSector || !world.castSectorCaucusBallot) return false;
    if (this.hunger < 22 || this.warmth < 20 || this.hp < 30 || this.combatTargetId > 0 || this.fleeTarget) return false;
    if (this.hasUncontrolledFireNear && this.hasUncontrolledFireNear(world, 2)) return false;
    const sectors = ['industry', 'food', 'security'];
    for (let i = 0; i < sectors.length; i++) {
      const sec = sectors[i];
      const cauc = world.sectorCaucuses[sec];
      if (!cauc || cauc.tallied) continue;
      if (cauc.attendeeIds && cauc.attendeeIds.indexOf(this.id) !== -1) continue;
      if (!world.isNpcEligibleForSector(sec, this)) continue;
      const d = Math.abs(cauc.venueX - this.x) + Math.abs(cauc.venueY - this.y);
      if (d <= 3) {
        if (world.castSectorCaucusBallot(sec, this, npcs)) {
          this.action = `Voted in ${world.getSectorTitleLabel ? world.getSectorTitleLabel(sec) : sec} caucus`;
          this._didStationaryWork = true;
          this.moveCooldown = 3;
          return true;
        }
        continue;
      }
      if (this.moveAdjacentTo(world, cauc.venueX, cauc.venueY) || this.moveToward(world, cauc.venueX, cauc.venueY)) {
        this.action = `Heading to ${world.getSectorTitleLabel ? world.getSectorTitleLabel(sec) : sec} caucus`;
        return true;
      }
    }
    return false;
  }
  });
})();
