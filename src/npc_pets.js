// src/npc_pets.js — v3.5.0: Cash Etchem's Pet Companion System
// Zero A* pathfinding, zero hunger/cold/sleep overhead, flat monomorphic pet objects.
window.Sim = window.Sim || {};

(() => {
  'use strict';

  const MAX_VILLAGE_PETS = 8;
  const MAX_PETS_PER_NPC = 1;
  const PET_TRAIT_NAMES = Object.freeze(['Ember', 'Thundershock', 'Absorb', 'Water Gun', 'Quick Attack', 'Intimidate']);
  const PET_TRAITS = Object.freeze({
    Ember:        Object.freeze({ name: 'Ember',        color: '#f97316', desc: '-30% owner winter warmth drain & halves nearby campfire burn.' }),
    Thundershock: Object.freeze({ name: 'Thundershock', color: '#facc15', desc: 'Cooldown zap + stun against anyone attacking/brawling the owner.' }),
    Absorb:       Object.freeze({ name: 'Absorb',       color: '#4ade80', desc: 'Passive HP regen when owner is injured + bonus berries/herbs while foraging.' }),
    'Water Gun':  Object.freeze({ name: 'Water Gun',    color: '#38bdf8', desc: 'Auto-douses adjacent flames near owner or pet.' }),
    'Quick Attack': Object.freeze({ name: 'Quick Attack', color: '#e2e8f0', desc: '+10% owner movement speed.' }),
    Intimidate:   Object.freeze({ name: 'Intimidate',   color: '#a855f7', desc: 'Deters Syndicate extortion, pickpocketing, and wildlife raids.' })
  });

  function isCatchingUnlocked(world, npcs = null) {
    if (!world) return false;
    if (Sim.SpecialAbilities && Sim.SpecialAbilities.getActiveGuest) {
      return Boolean(Sim.SpecialAbilities.getActiveGuest(world, 'cash_etchem', npcs));
    }
    const roster = npcs || world._npcsRef;
    if (!roster) return false;
    for (let i = 0; i < roster.length; i++) {
      const n = roster[i];
      if (n && n.alive && n.specialGuestId === 'cash_etchem' && !n.isOffMap && !n.isExiled && !n.isImprisoned &&
          (world.tickCount || 0) >= (n.incapacitatedUntil || 0)) {
        return true;
      }
    }
    return false;
  }

  function countActivePets(world) {
    if (!world || !Array.isArray(world.pets)) return 0;
    let c = 0;
    for (let i = 0; i < world.pets.length; i++) {
      if (world.pets[i] && world.pets[i].active) c++;
    }
    return c;
  }

  function getPetForNpc(world, npc) {
    if (!world || !npc || !npc.petId || !Array.isArray(world.pets)) return null;
    for (let i = 0; i < world.pets.length; i++) {
      const p = world.pets[i];
      if (p && p.active && p.id === npc.petId) return p;
    }
    return null;
  }

  function hasPetTrait(world, npc, traitName) {
    const p = getPetForNpc(world, npc);
    return Boolean(p && p.trait === traitName);
  }

  function findSnapTileNear(world, tx, ty) {
    if (!world) return { x: tx, y: ty };
    const T = Sim.CONFIG.TILES;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    for (let i = 0; i < dirs.length; i++) {
      const nx = tx + dirs[i][0];
      const ny = ty + dirs[i][1];
      if (!world.inBounds(nx, ny)) continue;
      const t = world.grid[ny][nx];
      if (!t || t.onFire || t.frontierLocked || t.type === T.WATER || t.type === T.CLIFF) continue;
      if (world.isTileWalkable && !world.isTileWalkable(t)) continue;
      return { x: nx, y: ny };
    }
    return { x: tx, y: ty };
  }

  function createPetFromWildlife(world, npc, animal, traitOverride = '', log = null) {
    if (!world || !npc || !animal) return null;
    if (!Array.isArray(world.pets)) world.pets = [];
    if (countActivePets(world) >= MAX_VILLAGE_PETS) return null;
    if (npc.petId > 0 && getPetForNpc(world, npc)) return null;

    const trait = (traitOverride && PET_TRAITS[traitOverride])
      ? traitOverride
      : PET_TRAIT_NAMES[Math.floor(Math.random() * PET_TRAIT_NAMES.length)];
    const id = (world._nextPetId = (world._nextPetId || 0) + 1);
    const kind = animal.kind === 'boar' ? 'boar' : 'deer';
    const pet = {
      id,
      active: true,
      ownerId: npc.id,
      kind,
      species: kind === 'boar' ? 'Bristle Boar' : 'Forest Fawn',
      trait,
      x: animal.x | 0,
      y: animal.y | 0,
      rx: animal.x,
      ry: animal.y,
      facing: 1,
      zapCdUntil: 0,
      sparTicks: 0,
      sparCdUntil: 0,
      blockedTicks: 0,
      mourning: false,
      lingerUntilTick: 0
    };
    animal.active = false;
    world.pets.push(pet);
    npc.petId = id;
    if (npc.addJournal) npc.addJournal(world, `Tamed a ${pet.species} companion [${pet.trait}]`);
    if (npc.say) npc.say(`Gotcha! Meet my ${pet.species} (${pet.trait})!`, 'eureka', true);
    const emit = typeof log === 'function' ? log : world.log;
    if (emit) emit(`COMPANION TAMED! ${npc.name} tamed a ${pet.species} with [${pet.trait}]!`, 'life', { pos: [pet.x, pet.y], npcId: npc.id });
    return pet;
  }

  function tryTameNearbyWildlife(npc, world, npcs = null, log = null) {
    if (!npc || !world || !npc.alive || npc.isOffMap || npc.isExiled || npc.isImprisoned || npc.isUndead) return false;
    if (npc.petId > 0 && getPetForNpc(world, npc)) return false;
    if (countActivePets(world) >= MAX_VILLAGE_PETS) return false;
    if (!isCatchingUnlocked(world, npcs)) return false;
    if (!Array.isArray(world.wildlife) || world.wildlife.length === 0) return false;

    const isCash = npc.specialGuestId === 'cash_etchem';
    const maxR = isCash ? 14 : 3;
    let best = null;
    let bestD = maxR + 1;
    for (let i = 0; i < world.wildlife.length; i++) {
      const an = world.wildlife[i];
      if (!an || !an.active) continue;
      if (world.isTileUnlocked && !world.isTileUnlocked(an.x, an.y)) continue;
      const d = Math.max(Math.abs(an.x - npc.x), Math.abs(an.y - npc.y));
      if (d < bestD) { bestD = d; best = an; }
    }
    if (!best) return false;
    if (bestD <= 3) {
      const chance = isCash ? 0.60 : 0.20;
      if (Math.random() < chance) {
        return Boolean(createPetFromWildlife(world, npc, best, '', log));
      }
      return false;
    }
    if (isCash && npc.moveToward && npc.moveToward(world, best.x, best.y)) {
      npc.action = 'Tracking wild critter to tame!';
      return true;
    }
    return false;
  }

  function stepPets(world, npcs, log = null) {
    if (!world || !Array.isArray(world.pets) || world.pets.length === 0) return;
    const roster = npcs || world._npcsRef || [];
    const now = world.tickCount || 0;
    const T = Sim.CONFIG.TILES;
    let hasInactive = false;

    for (let i = 0; i < world.pets.length; i++) {
      const pet = world.pets[i];
      if (!pet || !pet.active) { hasInactive = true; continue; }
      if (pet.sparTicks > 0) pet.sparTicks--;

      const owner = pet.ownerId > 0 ? roster[pet.ownerId - 1] : null;
      if (!owner || !owner.alive) {
        if (!pet.mourning) {
          pet.mourning = true;
          pet.lingerUntilTick = now + 360;
          if (owner) {
            const snap = findSnapTileNear(world, owner.x, owner.y);
            pet.x = snap.x; pet.y = snap.y; pet.rx = snap.x; pet.ry = snap.y;
          }
        } else if (now >= pet.lingerUntilTick) {
          pet.active = false;
          hasInactive = true;
          if (owner) owner.petId = 0;
        }
        continue;
      }
      if (owner.isOffMap || owner.inLodging) {
        pet.x = owner.x; pet.y = owner.y; pet.rx = owner.x; pet.ry = owner.y;
        continue;
      }

      const dist = Math.max(Math.abs(owner.x - pet.x), Math.abs(owner.y - pet.y));
      const badTile = !world.inBounds(pet.x, pet.y) || world.grid[pet.y][pet.x].type === T.WATER;
      if (dist > 10 || badTile || pet.blockedTicks > 24) {
        // Silent snap-back when separated across walls/rivers or > 10 tiles
        const snap = findSnapTileNear(world, owner.x, owner.y);
        pet.x = snap.x;
        pet.y = snap.y;
        pet.rx = snap.x;
        pet.ry = snap.y;
        pet.blockedTicks = 0;
      } else if (dist > 2 && (now % 3 === (pet.id % 3))) {
        // Zero-A* single-step breadcrumb follow
        const tx = (typeof owner._petCrumbX === 'number' && owner._petCrumbX >= 0) ? owner._petCrumbX : owner.x;
        const ty = (typeof owner._petCrumbY === 'number' && owner._petCrumbY >= 0) ? owner._petCrumbY : owner.y;
        const sx = Math.sign(tx - pet.x);
        const sy = Math.sign(ty - pet.y);
        const nx = pet.x + sx;
        const ny = pet.y + sy;
        const tryStep = (cx, cy) => {
          if (!world.inBounds(cx, cy)) return false;
          const t = world.grid[cy][cx];
          if (!t || t.onFire || t.frontierLocked || t.type === T.WATER || t.type === T.CLIFF) return false;
          if (world.isTileWalkable && !world.isTileWalkable(t)) return false;
          if (cx > pet.x) pet.facing = 1;
          else if (cx < pet.x) pet.facing = -1;
          pet.x = cx; pet.y = cy;
          pet.blockedTicks = 0;
          return true;
        };
        if (!tryStep(nx, ny) && !(sx !== 0 && tryStep(nx, pet.y)) && !(sy !== 0 && tryStep(pet.x, ny))) {
          pet.blockedTicks++;
        }
      }

      // Smooth visual lerp
      pet.rx += (pet.x - pet.rx) * 0.25;
      pet.ry += (pet.y - pet.ry) * 0.25;

      // Passive Elemental Trait Effects
      if (pet.trait === 'Absorb' && owner.hp < (owner.maxHp || 100) && now % 12 === 0) {
        owner.hp = Math.min(owner.maxHp || 100, owner.hp + 0.96);
      } else if (pet.trait === 'Water Gun' && now % 10 === 0 && world.activeBlazes && world.activeBlazes.length > 0) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const fx = owner.x + dx, fy = owner.y + dy;
            if (!world.inBounds(fx, fy)) continue;
            const ft = world.grid[fy][fx];
            if (ft && ft.onFire) {
              ft.onFire = false;
              ft.temp = 24;
              if (world.stats) world.stats.bucketDouses = (world.stats.bucketDouses || 0) + 1;
            }
          }
        }
      } else if (pet.trait === 'Ember' && now % 30 === 0) {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const cx = owner.x + dx, cy = owner.y + dy;
            if (!world.inBounds(cx, cy)) continue;
            const ct = world.grid[cy][cx];
            if (ct && (ct.type === T.CAMPFIRE || ct.type === T.HEARTH) && ct.fuel > 0) {
              ct.fuel = Math.min(ct.type.fuel || 200, ct.fuel + 1);
            }
          }
        }
      }
    }

    if (hasInactive && now % 120 === 0) {
      for (let i = world.pets.length - 1; i >= 0; i--) {
        if (!world.pets[i] || !world.pets[i].active) world.pets.splice(i, 1);
      }
    }
  }

  function triggerThundershockDefense(world, defender, attacker) {
    if (!world || !defender || !attacker) return false;
    const pet = getPetForNpc(world, defender);
    if (!pet || pet.trait !== 'Thundershock') return false;
    const now = world.tickCount || 0;
    if (now < (pet.zapCdUntil || 0)) return false;
    pet.zapCdUntil = now + 180;
    attacker.hp = Math.max(10, (attacker.hp || 50) - 6);
    attacker.stunTimer = Math.max(attacker.stunTimer || 0, 14);
    attacker.hitFlash = 10;
    if (attacker.say) attacker.say('Bzzt! That pet shocked me!', 'danger', true);
    return true;
  }

  function isProtectedByIntimidate(world, target, npcs = null) {
    if (!world || !target) return false;
    return hasPetTrait(world, target, 'Intimidate');
  }

  function isAreaIntimidated(world, x, y, npcs = null) {
    if (!world || !Array.isArray(world.pets) || world.pets.length === 0) return false;
    for (let i = 0; i < world.pets.length; i++) {
      const p = world.pets[i];
      if (p && p.active && p.trait === 'Intimidate' && !p.mourning) {
        if ((Math.abs(p.x - x) + Math.abs(p.y - y)) <= 5) return true;
      }
    }
    return false;
  }

  function tryFriendlyPetSpar(npcA, npcB, world, log = null) {
    if (!npcA || !npcB || !world || npcA === npcB) return false;
    const pA = getPetForNpc(world, npcA);
    const pB = getPetForNpc(world, npcB);
    if (!pA || !pB || pA.mourning || pB.mourning) return false;
    const now = world.tickCount || 0;
    if (now < (pA.sparCdUntil || 0) || now < (pB.sparCdUntil || 0)) return false;
    const inTavern = Boolean(world.isInsideTavern && world.isInsideTavern(npcA.x, npcA.y));
    const idx = npcA.y * world.w + npcA.x;
    const inPlaza = Boolean(world.zoneGrid && world.zoneGrid[idx] === 1);
    if (!inTavern && !inPlaza) return false;
    pA.sparTicks = 36;
    pB.sparTicks = 36;
    pA.sparCdUntil = now + 600;
    pB.sparCdUntil = now + 600;
    if (npcA.adjustFun) npcA.adjustFun(10);
    if (npcB.adjustFun) npcB.adjustFun(10);
    if (npcA.say) npcA.say(`${pA.species}, ${pA.trait}!`, 'social', true);
    const emit = typeof log === 'function' ? log : world.log;
    if (emit) emit(`PET SPAR! ${npcA.name}'s ${pA.species} [${pA.trait}] playfully sparred with ${npcB.name}'s ${pB.species} [${pB.trait}]!`, 'life', { pos: [npcA.x, npcA.y] });
    return true;
  }

  Sim.Pets = {
    MAX_VILLAGE_PETS,
    MAX_PETS_PER_NPC,
    PET_TRAIT_NAMES,
    PET_TRAITS,
    isCatchingUnlocked,
    countActivePets,
    getPetForNpc,
    hasPetTrait,
    createPetFromWildlife,
    tryTameNearbyWildlife,
    stepPets,
    triggerThundershockDefense,
    isProtectedByIntimidate,
    isAreaIntimidated,
    tryFriendlyPetSpar
  };
})();
