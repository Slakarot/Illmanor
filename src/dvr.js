// src/dvr.js — Sim.DVR: Lightweight Vignette Event Ring Buffer (Retiring Full-Grid DVR in v2.2.0b)
// Zero per-tick allocations: records compact frozen Chronicle Stage snapshots ONLY when qualifying dramatic events fire.
window.Sim = window.Sim || {};

(() => {
  'use strict';

  const MAX_VIGNETTES = 160;
  let _ring = new Array(MAX_VIGNETTES);
  let _head = 0;
  let _count = 0;
  let _nextId = 1;
  let _pursuitCd = Object.create(null);

  function formatWeaponDisplayName(raw) {
    if (!raw) return 'none';
    const key = String(raw).trim().toLowerCase();
    switch (key) {
      case 'stone_axe':
      case 'slash': return 'stone axe';
      case 'wood_club':
      case 'blunt': return 'wood club';
      case 'iron_axe':
      case 'iron_cleave': return 'iron axe';
      case 'iron_blade':
      case 'pry_dagger': return 'iron blade';
      case 'blighted_ration':
      case 'blight': return 'blighted ration';
      case 'poison':
      case 'poison_vial': return 'nightshade toxin';
      case 'wood_torch': return 'torch';
      default: return (Sim.formatItemName ? Sim.formatItemName(key) : key.replace(/_/g, ' '));
    }
  }
  Sim.formatWeaponDisplayName = formatWeaponDisplayName;

  function hasTrait(subj, id) {
    if (!subj || !id) return false;
    if (typeof subj.hasTrait === 'function') return Boolean(subj.hasTrait(id));
    if (subj.traitSet && subj.traitSet[id]) return true;
    const arr = subj.traits;
    if (Array.isArray(arr)) {
      for (let i = 0; i < arr.length; i++) if (arr[i] === id) return true;
    }
    return false;
  }

  function resolveSubtype(category, subMode, targetKind) {
    const cat = String(category || '');
    const sm = String(subMode || '');
    const tk = String(targetKind || '');
    if (cat === 'sabotage') {
      if (sm === 'wall_smash') return 'turf_sabotage';
      if (sm === 'blighted_ration') return 'blighted_ration';
      return 'turf_sabotage';
    }
    if (cat === 'theft') {
      if (sm === 'mugging') return 'mugging';
      if (sm === 'trap_raid' || sm === 'poach') return 'trap_raid';
      if (sm === 'sabotage') return 'blighted_ration';
      return 'larder_theft';
    }
    if (cat === 'mugging') return 'mugging';
    if (cat === 'poaching') return 'poaching';
    if (cat === 'arson') {
      if (sm === 'cult_pyre' || tk === 'cult_pyre') return 'cult_pyre';
      if (tk === 'wood_wall') return 'wall_arson';
      if (tk === 'rack') return 'rack_arson';
      return 'brush_arson';
    }
    if (cat === 'imprisoned') {
      if (sm === 'pillory') return 'pillory_stocks';
      if (sm === 'remand') return 'gaol_remand';
      return 'gaol_lockup';
    }
    if (cat === 'forensics') {
      if (sm === 'informant') return 'informant_flipped';
      if (sm === 'sigil') return 'occult_sigil';
      if (sm === 'sleuth') return 'crime_scene_clue';
      if (sm === 'coroner_overruled') return 'coroner_overruled';
      return 'coroner_autopsy';
    }
    if (cat === 'underworld') {
      if (sm === 'intimidation') return 'witness_intimidated';
      if (sm === 'contraband') return 'contraband_fenced';
      if (sm === 'cult_vigil') return 'cult_vigil';
      if (sm === 'bribe') return 'council_bribe';
      return 'underworld';
    }
    if (cat === 'peacemaker_mediation' && sm === 'brawl_breakup') return 'brawl_breakup';
    return cat;
  }

  function resolveBadgeText(category, subtype) {
    switch (subtype) {
      case 'turf_sabotage':
      case 'blighted_ration': return 'SABOTAGE';
      case 'larder_theft':
      case 'trap_raid': return 'THEFT';
      case 'mugging': return 'MUGGING';
      case 'poaching': return 'POACHING';
      case 'wall_arson':
      case 'rack_arson':
      case 'brush_arson': return 'ARSON';
      case 'cult_pyre': return 'CULT PYRE';
      case 'pillory_stocks': return 'STOCKS';
      case 'gaol_remand': return 'REMAND';
      case 'gaol_lockup': return 'TOWN JAIL';
      case 'coroner_autopsy': return 'AUTOPSY';
      case 'coroner_overruled':
      case 'crime_scene_clue': return 'FORENSICS';
      case 'occult_sigil': return 'OCCULT SIGIL';
      case 'informant_flipped': return 'INFORMANT';
      case 'witness_intimidated': return 'INTIMIDATION';
      case 'contraband_fenced': return 'SMUGGLING';
      case 'cult_vigil': return 'CULT VIGIL';
      case 'council_bribe': return 'BRIBE';
      case 'extortion': return 'EXTORTION';
      case 'black_market_poison': return 'BLACK MARKET';
      case 'pillory_pelting': return 'STOCKS';
      case 'tribunal': return 'TRIAL';
      case 'boundary_brawl': return 'BOUNDARY BRAWL';
      case 'tavern_brawl': return 'TAVERN BRAWL';
      case 'arena_bout': return 'ARENA BOUT';
      case 'peacemaker_mediation': return 'FEUD TRUCE';
      case 'brawl_breakup': return 'BRAWL BREAKUP';
      case 'charter_vote': return 'CHARTER VOTE';
      case 'exile_alert': return 'EXILE ALERT';
      case 'affair_exposed': return 'BETRAYAL';
      case 'clan_founded': return 'CLAN FOUNDED';
      default:
        if (String(subtype || '').indexOf('eureka') === 0) return 'EUREKA';
        return String(category || '').replace(/_/g, ' ').toUpperCase();
    }
  }

  function resolveTargetProp(category, subtype, targetKind) {
    switch (subtype) {
      case 'turf_sabotage':
        return (targetKind === 'wood_crate' || targetKind === 'smashed_crate') ? 'smashed_crate' : 'wall_section';
      case 'blighted_ration': return 'tainted_ration';
      case 'larder_theft': return 'chest';
      case 'mugging': return 'none';
      case 'poaching': return 'wild_game';
      case 'trap_raid': return 'fish_trap';
      case 'wall_arson': return 'wood_wall';
      case 'rack_arson': return 'rack';
      case 'brush_arson': return 'brush';
      case 'cult_pyre': return 'cult_pyre';
      case 'pillory_stocks':
      case 'pillory_pelting': return 'pillory';
      case 'gaol_lockup':
      case 'gaol_remand': return 'cell_bars';
      case 'coroner_autopsy':
      case 'coroner_overruled': return 'morgue_slab';
      case 'crime_scene_clue': return 'clue_marker';
      case 'occult_sigil': return 'occult_sigil';
      case 'informant_flipped':
      case 'witness_intimidated':
      case 'extortion':
      case 'council_bribe':
      case 'black_market_poison': return 'none';
      case 'contraband_fenced': return 'contraband_crate';
      case 'cult_vigil': return 'occult_shrine';
      case 'clan_founded': return 'clan_banner';
      default:
        if (String(subtype || '').indexOf('eureka') === 0) return 'craft_station';
        return targetKind ? String(targetKind) : 'none';
    }
  }

  const EXECUTION_BARKS = Object.freeze([
    `"Wait, why did they paint an X right here?"`,
    `"Is that shadow... getting bigger?"`,
    `"Look, I can explain—"`,
    `"Note to self: don't stand under heavy iron."`
  ]);
  const SMITE_BARKS = Object.freeze([
    `"I swear I'll pay my taxes!"`,
    `"Wait—the sky isn't even cloudy!"`,
    `"The heavens had enough of them!"`,
    `"Note to self: don't tempt fate."`
  ]);

  function resolveAnimVariant(category, subtype, actor, target, spec = null, id = 1) {
    const cat = String(category || '');
    const sm = (spec && spec.subMode) ? String(spec.subMode) : '';
    const w = (spec && spec.weaponUsed) ? String(spec.weaponUsed) : ((actor && actor.tool) || 'none');
    if (cat === 'murder' || cat === 'arena_bout' || cat === 'tavern_brawl' || cat === 'boundary_brawl') {
      if (hasTrait(actor, 'cold_blooded') || w === 'iron_blade' || w === 'pry_dagger') return 1;
      if (hasTrait(actor, 'brawler') || w === 'wood_club' || w === 'none') return 2;
      return 0;
    }
    if (subtype === 'larder_theft' || cat === 'arson') {
      if (sm === 'spotted') return 1;
      if (hasTrait(actor, 'deceitful') || hasTrait(actor, 'cold_blooded') || (id & 1) === 0) return 0;
      return 1;
    }
    if (cat === 'tribunal') {
      const qr = (spec && typeof spec.quorumRatio === 'number') ? spec.quorumRatio : 0;
      if ((qr > 0 && qr < 0.85) || hasTrait(target, 'wrathful') || hasTrait(target, 'vengeful') || hasTrait(target, 'brawler')) return 1;
      return 0;
    }
    return 0;
  }

  function pickTraitBark(category, actor, target, spec = null) {
    if (spec && spec.barkText) return String(spec.barkText);
    const tName = (target && target.name) ? target.name : 'them';
    const aName = (actor && actor.name) ? actor.name : 'Someone';
    const sm = (spec && spec.subMode) ? String(spec.subMode) : '';
    const st = (spec && spec.subtype) ? String(spec.subtype) : resolveSubtype(category, sm, spec && spec.targetKind);
    const barkSeed = ((actor && actor.id ? actor.id * 31 : 0) + (target && target.id ? target.id * 17 : 0) + (spec && spec.tick ? (spec.tick | 0) : _nextId)) >>> 0;
    const pick = (arr) => arr[barkSeed % arr.length];

    // Subtype-first dispatch so distinct actions never collide on dialogue barks
    if (st === 'turf_sabotage') {
      const isCrate = Boolean(spec && (spec.targetKind === 'wood_crate' || spec.targetProp === 'smashed_crate'));
      if (isCrate) {
        if (hasTrait(actor, 'vengeful')) return `"Every crate you hoard pays for this grudge, ${tName}!"`;
        return `"Hope you didn't need those crates, ${tName}!"`;
      }
      if (hasTrait(actor, 'vengeful')) return `"Every timber you laid on our line comes down tonight!"`;
      return `"Keep your fence off our lawn, ${tName}!"`;
    }
    if (st === 'affair_exposed') {
      if (hasTrait(actor, 'stoic') || hasTrait(actor, 'cold_blooded')) return `"Pack your things. I have nothing left to say to you."`;
      if (sm === 'caught_indoors') return `"Right under our own roof, ${tName}?! We are done."`;
      return `"Take your pack and get off this doorstep, ${tName}!"`;
    }
    if (st === 'clan_founded') {
      const cName = (spec && spec.clanName) ? spec.clanName : 'our clan';
      const rName = (spec && spec.rivalClanName) ? spec.rivalClanName : 'their clan';
      if (sm === 'counter_pact') return `"${rName} isn't running this town unchallenged—raise ${cName}!"`;
      return `"Raise the ${cName} banner—our hearths stand together!"`;
    }
    if (category === 'eureka' || st.indexOf('eureka') === 0) {
      const disc = (spec && spec.discipline) ? String(spec.discipline) : ((actor && actor.geniusRole) || '');
      if (disc === 'Cultivator') return `"Seed, furrow, and sun—the valley will never starve again!"`;
      if (disc === 'Blacksmith') return `"Heat the billet, fold the steel—now we're cooking!"`;
      if (disc === 'Mason') return `"One clean strike splits stone into lasting shelter."`;
      if (disc === 'Alchemist' || disc === 'Healer') return `"Measure the essence—body and mind can both be mended!"`;
      if (disc === 'Hunter') return `"Read the tracks, draw smooth, breathe out—strike true."`;
      if (disc === 'Sleuth') return `"Every thread connects. Nothing stays buried in this valley!"`;
      if (disc === 'Hearth Priest') return `"By ember and oath, let the hearthlight never fail."`;
      if (disc === 'Gravetender') return `"Steady lantern, quiet ledger—the fallen keep their voice."`;
      if (hasTrait(actor, 'stoic')) return `"I see the pattern now. It works."`;
      return `"Oh! Wait—that actually works!"`;
    }
    if (st === 'blighted_ration') {
      return `"Try this grain—compliments of the harvest."`;
    }
    if (st === 'larder_theft') {
      if (sm === 'spotted') return `"Hey! Stop—thief at the pantry!"`;
      return pick([
        `"Look, nobody was watching the pantry."`,
        `"Just borrowing this indefinitely."`,
        `"A shadow slips out of the pantry with a suspiciously heavy sack."`
      ]);
    }
    if (st === 'mugging') {
      return `"Hand over that food, ${tName}—or else!"`;
    }
    if (st === 'poaching') {
      if (sm === 'spotted') return `"Poacher! Hands off our yard's game, ${aName}!"`;
      return `"Easy—plenty of game roaming these yards."`;
    }
    if (st === 'trap_raid') {
      return `"Quiet hands lift the wicker trap before dawn."`;
    }
    if (st === 'wall_arson') {
      if (hasTrait(actor, 'pyromaniac')) return `"Watch how hungry the embers climb the timbers..."`;
      return `"Dry cabin timbers catch fast in the dark..."`;
    }
    if (st === 'rack_arson') {
      return `"Watch the curing rack go up in sparks!"`;
    }
    if (st === 'brush_arson') {
      if (hasTrait(actor, 'pyromaniac')) return `"Watch how hungry the embers dance..."`;
      return `"A hidden spark catches dry brush in the dark."`;
    }
    if (st === 'cult_pyre') {
      return `"Feed the ember—let the valley witness the flame!"`;
    }
    if (st === 'pillory_stocks') {
      return pick([
        `"Enjoy your morning in the Stocks, ${tName}!"`,
        `"Fresh air and ripe tomatoes await, ${tName}."`
      ]);
    }
    if (st === 'gaol_remand') {
      return `"Held in jail until the coroner speaks."`;
    }
    if (st === 'gaol_lockup') {
      return pick([
        `"The jail bars slam shut on ${tName}."`,
        `"I demand a recount."`
      ]);
    }
    if (st === 'coroner_autopsy') {
      return `"Wounds measured, time estimated—autopsy report filed."`;
    }
    if (st === 'coroner_overruled') {
      return `"This autopsy was falsified—exposing the truth!"`;
    }
    if (st === 'crime_scene_clue') {
      return `"The forensic trail doesn't lie—the lead locks in."`;
    }
    if (st === 'occult_sigil') {
      return `"An occult sigil carved beside the scene..."`;
    }
    if (st === 'informant_flipped') {
      return `"Give up the ringleader's name and save yourself, ${tName}."`;
    }
    if (st === 'witness_intimidated') {
      return `"Forget what you saw, ${tName}—or next time is worse."`;
    }
    if (st === 'contraband_fenced') {
      return `"Black-market iron changes hands at the valley border."`;
    }
    if (st === 'cult_vigil') {
      return `"Whispers rise beside the nocturnal basalt shrine."`;
    }
    if (st === 'council_bribe') {
      return pick([
        `"A quiet gift buys a softer gavel."`,
        `"Consider it a... campaign donation."`
      ]);
    }

    if (category === 'murder') {
      if (hasTrait(actor, 'vengeful')) return `"This debt is paid in blood, ${tName}."`;
      if (hasTrait(actor, 'cold_blooded')) return `"Nothing personal. Just quiet work."`;
      if (hasTrait(actor, 'bloodthirsty')) return `"Finally... the urge goes silent."`;
      if (hasTrait(actor, 'paranoid')) return `"You were going to strike first!"`;
      if (hasTrait(actor, 'zealot')) return `"The dark must be purged from this valley."`;
      return `"No witnesses. No mercy."`;
    }
    if (category === 'execution') {
      const tVal = (spec && typeof spec.tick === 'number') ? (spec.tick | 0) : _nextId;
      const aId = (actor && actor.id) ? (actor.id | 0) : 0;
      return EXECUTION_BARKS[((tVal + aId) >>> 0) % EXECUTION_BARKS.length];
    }
    if (category === 'divine_smite') {
      const tVal = (spec && typeof spec.tick === 'number') ? (spec.tick | 0) : _nextId;
      const aId = (actor && actor.id) ? (actor.id | 0) : 0;
      return SMITE_BARKS[((tVal + aId) >>> 0) % SMITE_BARKS.length];
    }
    if (category === 'tribunal') {
      const v = (spec && spec.verdict) ? String(spec.verdict).toUpperCase() : 'GUILTY';
      if (hasTrait(actor, 'zealot')) return `"The signs are clear—${v}!"`;
      if (hasTrait(actor, 'silver_tongued')) return `"Listen to the proof before you."`;
      return `"The evidence seals the verdict: ${v}."`;
    }
    if (category === 'arena_bout') {
      if (hasTrait(actor, 'brawler')) return `"Hah! Now that's a proper spar, ${tName}!"`;
      if (hasTrait(actor, 'stoic')) return `"Good footwork. Reset your guard."`;
      return `"A fair bout—the crowd goes wild!"`;
    }
    if (category === 'tavern_brawl') {
      if (hasTrait(actor, 'brawler')) return `"Say that again after another mug, ${tName}!"`;
      if (hasTrait(actor, 'vengeful')) return `"I haven't forgotten what you did!"`;
      return pick([
        `"Tables fly as ale spills across the floor!"`,
        `"Nobody spilled THAT much mead on purpose—fight's on!"`
      ]);
    }
    if (category === 'pillory_pelting') {
      if (hasTrait(actor, 'festive')) return `"Right on the nose! Festival aim!"`;
      if (hasTrait(actor, 'peacemaker')) return `"Serve your morning in the stocks and learn."`;
      return pick([
        `"Hey! Watch the face!"`,
        `"Who's growing this many tomatoes?!"`,
        `"My dignity will never recover from this."`
      ]);
    }
    if (category === 'extortion') {
      if (hasTrait(actor, 'silver_tongued')) return `"Quiet tribute keeps your shelves intact."`;
      if (hasTrait(actor, 'cold_blooded')) return `"Pay up, or remember what you owe."`;
      return `"A whispered threat changes hands in the dark."`;
    }
    if (category === 'black_market_poison') {
      return `"Keep the vial hidden. No names, no ledger."`;
    }
    if (category === 'exile_alert') {
      if (hasTrait(actor, 'vengeful')) return `"You cast me out—now watch the night!"`;
      return `"A shadow slips back past the boundary!"`;
    }
    if (category === 'election') {
      if (hasTrait(actor, 'stoic')) return `"I accept the burden of the hearth."`;
      if (hasTrait(actor, 'silver_tongued')) return `"Together we steer this valley forward."`;
      return pick([
        `"The ballots are counted. A new term begins."`,
        `"Wait—does Mayor come with better firewood?"`
      ]);
    }
    if (category === 'charter_vote') {
      const v = (spec && spec.verdict) ? spec.verdict : 'DECIDED';
      return `"The gavel falls—charter ${String(v).toUpperCase()}."`;
    }
    if (category === 'marriage') {
      if (hasTrait(actor, 'festive')) return `"To warmth, laughter, and one shared hearth!"`;
      if (hasTrait(actor, 'peacemaker')) return `"Two names, one roof, lasting peace."`;
      return `"${aName} and ${tName} join hearths as partners."`;
    }
    if (category === 'eureka') {
      if (hasTrait(actor, 'stoic')) return `"I see the pattern now. It works."`;
      return `"A flash of insight reshapes the valley's craft!"`;
    }
    if (category === 'arson') {
      if (sm === 'cult_pyre') return `"Feed the ember—let the valley witness the flame!"`;
      if (hasTrait(actor, 'pyromaniac')) return `"Watch how hungry the embers dance..."`;
      return `"A hidden spark catches dry timber in the dark."`;
    }
    if (category === 'theft') {
      if (sm === 'spotted') return `"Hey! Stop—thief at the stores!"`;
      if (sm === 'poach') return `"Quiet hands empty an unguarded trap."`;
      if (sm === 'sabotage') return `"Try this grain—compliments of the harvest."`;
      return `"A shadow slips away with a heavy sack."`;
    }
    if (category === 'pursuit') {
      if (sm === 'manhunt') return `"You can't outrun the town's sentence, ${tName}!"`;
      return pick([
        `"Hold it! Not on my shift, ${tName}!"`,
        `"Again?! Really, ${tName}?"`
      ]);
    }
    if (category === 'apprehension') {
      return `"Got you, ${tName}! Off to the Town Jail!"`;
    }
    if (category === 'imprisoned') {
      if (sm === 'pillory') return `"Enjoy your morning in the Stocks, ${tName}!"`;
      if (sm === 'remand') return `"Held in jail until the coroner speaks."`;
      return `"The cell bars slam shut on ${tName}."`;
    }
    if (category === 'boundary_brawl') {
      return `"Off our homestead lot, ${tName}!"`;
    }
    if (category === 'peacemaker_mediation') {
      if (st === 'brawl_breakup') return `"Enough! Lower your hands—both of you!"`;
      return `"Lower your fists—let the feud end here."`;
    }
    if (category === 'forensics') {
      if (sm === 'sleuth') return `"The facts don't lie—the cover-up ends here."`;
      if (sm === 'sigil') return `"An occult sigil carved beside the scene..."`;
      if (sm === 'coroner_overruled') return `"This autopsy was falsified—exposing the truth!"`;
      return `"Wounds measured, time estimated—report filed."`;
    }
    if (category === 'underworld') {
      if (sm === 'intimidation') return `"Forget what you saw, ${tName}—or next time is worse."`;
      if (sm === 'contraband') return `"Black-market iron changes hands at the border."`;
      if (sm === 'cult_vigil') return `"Whispers rise beside the nocturnal basalt shrine."`;
      if (sm === 'bribe') return `"A quiet gift buys a softer gavel."`;
      return `"Quiet bargains unfold in the shadows."`;
    }
    return '';
  }

  function recordVignette(world, spec) {
    if (!world || !spec || !spec.category) return null;
    const AppMod = Sim.Appearances;
    const curTick = world.tickCount || 0;
    const isPriority = Boolean(spec.force || spec.priority || spec.category === 'execution' || spec.category === 'divine_smite');
    // v2.8.13: Official executions & priority/force vignettes bypass minor-event and combat cooldowns!
    if (!isPriority && spec.category === 'pursuit') {
      const aId = (spec.actor && spec.actor.id) ? spec.actor.id : 0;
      const tId = (spec.target && spec.target.id) ? spec.target.id : 0;
      const pKey = `${aId}_${tId}`;
      const prevTick = _pursuitCd[pKey];
      if (prevTick !== undefined && (curTick - prevTick) < 400) return null;
      _pursuitCd[pKey] = curTick;
    }
    const id = _nextId++;
    const tx = (spec.x !== undefined && spec.x >= 0) ? (spec.x | 0) : ((spec.actor && spec.actor.x !== undefined) ? (spec.actor.x | 0) : 0);
    const ty = (spec.y !== undefined && spec.y >= 0) ? (spec.y | 0) : ((spec.actor && spec.actor.y !== undefined) ? (spec.actor.y | 0) : 0);
    const tile = (world.inBounds && world.inBounds(tx, ty) && world.grid && world.grid[ty]) ? world.grid[ty][tx] : null;
    const snowCover = (typeof spec.snowCover === 'number')
      ? spec.snowCover
      : ((world.snowGrid && world.inBounds && world.inBounds(tx, ty)) ? (world.snowGrid[ty * world.w + tx] || 0) : 0);
    const hour = world.hour !== undefined ? world.hour : 12;
    const isNight = (spec.isNight !== undefined) ? Boolean(spec.isNight) : (hour >= 20 || hour < 6);
    const isIndoors = (spec.isIndoors !== undefined) ? Boolean(spec.isIndoors) : Boolean(tile && tile.isIndoors);
    const stageBackdrop = spec.stageBackdrop || (
      (Sim.StageRenderer && Sim.StageRenderer.resolveStageBackdrop)
        ? Sim.StageRenderer.resolveStageBackdrop(world, tx, ty)
        : (AppMod && AppMod.resolveStageBackdrop ? AppMod.resolveStageBackdrop(world, tx, ty) : 'town_plaza')
    );
    const hh = String(Math.floor(hour)).padStart(2, '0');
    const mm = String(Math.floor((hour % 1) * 60)).padStart(2, '0');
    const day = world.day || 1;
    const season = world.season || 'Spring';
    const year = world.year || 1;
    const timeStr = spec.timeStr || `Y${year} ${season} D${day}, ${hh}:${mm}`;

    const snapActor = spec.actor
      ? (AppMod && AppMod.captureSnapshot ? AppMod.captureSnapshot(spec.actor, {
          world,
          weaponUsed: spec.weaponUsed || (spec.actor.tool || 'none'),
          hpBefore: spec.actorHpBefore !== undefined ? spec.actorHpBefore : spec.actor.hp,
          hpAfter: spec.actorHpAfter !== undefined ? spec.actorHpAfter : spec.actor.hp,
          forensicFlags: spec.actorFlags || null
        }) : spec.actor)
      : null;

    const snapTarget = spec.target
      ? (AppMod && AppMod.captureSnapshot ? AppMod.captureSnapshot(spec.target, {
          world,
          weaponUsed: spec.targetWeapon || (spec.target.tool || 'none'),
          hpBefore: spec.hpBefore !== undefined ? spec.hpBefore : spec.target.hp,
          hpAfter: spec.hpAfter !== undefined ? spec.hpAfter : spec.target.hp,
          forensicFlags: spec.targetFlags || null
        }) : spec.target)
      : null;

    const snapActorC = spec.actorC
      ? (AppMod && AppMod.captureSnapshot ? AppMod.captureSnapshot(spec.actorC, {
          world,
          weaponUsed: spec.actorCWeapon || (spec.actorC.tool || 'none'),
          hpBefore: spec.actorCHpBefore !== undefined ? spec.actorCHpBefore : spec.actorC.hp,
          hpAfter: spec.actorCHpAfter !== undefined ? spec.actorCHpAfter : spec.actorC.hp,
          forensicFlags: spec.actorCFlags || null
        }) : spec.actorC)
      : null;

    const snapOfficial = spec.official
      ? (AppMod && AppMod.captureSnapshot ? AppMod.captureSnapshot(spec.official, {
          world,
          forensicFlags: spec.officialFlags || null
        }) : spec.official)
      : null;

    const subtype = spec.subtype ? String(spec.subtype) : resolveSubtype(spec.category, spec.subMode, spec.targetKind);
    const badgeText = spec.badgeText ? String(spec.badgeText) : (
      (subtype === 'clan_founded' && spec.subMode === 'counter_pact') ? 'COUNTER-PACT' : resolveBadgeText(spec.category, subtype)
    );
    const targetProp = spec.targetProp ? String(spec.targetProp) : resolveTargetProp(spec.category, subtype, spec.targetKind);
    const animVariant = (typeof spec.animVariant === 'number')
      ? (spec.animVariant | 0)
      : resolveAnimVariant(spec.category, subtype, spec.actor || snapActor, spec.target || snapTarget, spec, id);

    const vig = {
      id,
      tick: world.tickCount || 0,
      day,
      season,
      year,
      hour,
      timeStr,
      category: String(spec.category),
      subtype,
      badgeText,
      targetProp,
      animVariant,
      isMutual: Boolean(spec.isMutual),
      resistedArrest: Boolean(spec.resistedArrest),
      roundMask: (spec.roundMask | 0),
      roundCount: (spec.roundCount | 0),
      dmgLeft: (spec.dmgLeft | 0),
      dmgRight: (spec.dmgRight | 0),
      winnerSlot: (spec.winnerSlot | 0),
      motive: spec.motive ? String(spec.motive) : '',
      rounds: Array.isArray(spec.rounds) ? spec.rounds.slice(0, 6) : null,
      discipline: spec.discipline ? String(spec.discipline) : ((spec.actor && spec.actor.geniusRole) || ''),
      clanColor: spec.clanColor ? String(spec.clanColor) : '',
      clanTrim: spec.clanTrim ? String(spec.clanTrim) : '#f8fafc',
      clanName: spec.clanName ? String(spec.clanName) : '',
      rivalClanName: spec.rivalClanName ? String(spec.rivalClanName) : '',
      headline: String(spec.headline || badgeText || spec.category.toUpperCase()),
      x: tx,
      y: ty,
      originX: (spec.originX !== undefined && spec.originX >= 0) ? (spec.originX | 0) : -1,
      originY: (spec.originY !== undefined && spec.originY >= 0) ? (spec.originY | 0) : -1,
      stageBackdrop,
      subMode: spec.subMode ? String(spec.subMode) : '',
      targetKind: spec.targetKind ? String(spec.targetKind) : '',
      snowCover: Math.round(snowCover * 100) / 100,
      weather: world.weather || 'Clear',
      tempC: Math.round((world.ambientTemp !== undefined ? world.ambientTemp : 12) * 10) / 10,
      isNight,
      isIndoors,
      actor: snapActor,
      target: snapTarget,
      actorC: snapActorC,
      official: snapOfficial,
      evidenceTags: Array.isArray(spec.evidenceTags) ? spec.evidenceTags.slice(0, 6) : [],
      verdict: spec.verdict ? String(spec.verdict) : '',
      quorumRatio: typeof spec.quorumRatio === 'number' ? spec.quorumRatio : 0,
      quorumAccusers: typeof spec.quorumAccusers === 'number' ? spec.quorumAccusers : 0,
      quorumNeeded: typeof spec.quorumNeeded === 'number' ? spec.quorumNeeded : 0,
      stolenItems: spec.stolenItems ? String(spec.stolenItems) : '',
      weaponUsed: spec.weaponUsed ? String(spec.weaponUsed) : ((snapActor && snapActor.weaponUsed) || 'none'),
      barkText: pickTraitBark(spec.category, spec.actor || snapActor, spec.target || snapTarget, Object.assign({}, spec, { subtype, tick: curTick }))
    };

    _ring[_head] = vig;
    _head = (_head + 1) % MAX_VIGNETTES;
    if (_count < MAX_VIGNETTES) _count++;

    if (typeof Sim.DVR.onVignetteAdded === 'function') {
      Sim.DVR.onVignetteAdded(vig);
    }
    return vig;
  }

  function getAll() {
    const out = [];
    for (let i = 0; i < _count; i++) {
      const idx = (_head - 1 - i + MAX_VIGNETTES) % MAX_VIGNETTES;
      const v = _ring[idx];
      if (v) out.push(v);
    }
    return out; // newest first
  }

  function getById(id) {
    if (!id) return null;
    for (let i = 0; i < _count; i++) {
      const idx = (_head - 1 - i + MAX_VIGNETTES) % MAX_VIGNETTES;
      const v = _ring[idx];
      if (v && v.id === id) return v;
    }
    return null;
  }

  function getByTick() {
    // Removed in v2.2.0g to enforce strict 1-to-1 vignetteId ownership (zero same-tick cross-binding).
    return null;
  }

  function getLatest() {
    if (_count === 0) return null;
    return _ring[(_head - 1 + MAX_VIGNETTES) % MAX_VIGNETTES] || null;
  }

  function getPrevNext(id) {
    const list = getAll(); // newest first
    const idx = list.findIndex(v => v && v.id === id);
    if (idx < 0) return { prev: null, next: null, index: -1, total: list.length };
    return {
      // Chronologically older = higher index in newest-first list
      prev: idx + 1 < list.length ? list[idx + 1] : null,
      next: idx - 1 >= 0 ? list[idx - 1] : null,
      index: list.length - idx,
      total: list.length
    };
  }

  function reset() {
    _ring = new Array(MAX_VIGNETTES);
    _head = 0;
    _count = 0;
    _nextId = 1;
    _pursuitCd = Object.create(null);
  }

  // Canonical registry of every DVR event type across all 51 recordVignette callsites (v2.2.3c).
  // Verified dynamically by test_v223c_dvr_full_roster.js — adding a new callsite without a roster entry fails CI.
  const EVENT_ROSTER = Object.freeze([
    // Combat / Brawls
    Object.freeze({ id: 'boundary_brawl', category: 'boundary_brawl', subtype: 'boundary_brawl', subMode: '', targetKind: '', stageBackdrop: 'homestead_yard', durationFrames: 150, hasActorB: true, weaponUsed: 'wood_club', verdict: '', discipline: '', clanName: '', isMutual: true, resistedArrest: false }),
    Object.freeze({ id: 'tavern_brawl', category: 'tavern_brawl', subtype: 'tavern_brawl', subMode: '', targetKind: '', stageBackdrop: 'mead_hall', durationFrames: 150, hasActorB: true, weaponUsed: 'ale_mug', verdict: '', discipline: '', clanName: '', isMutual: true, resistedArrest: false }),
    Object.freeze({ id: 'arena_bout', category: 'arena_bout', subtype: 'arena_bout', subMode: '', targetKind: '', stageBackdrop: 'arena', durationFrames: 180, hasActorB: true, weaponUsed: 'wood_club', verdict: '', discipline: '', clanName: '', isMutual: true, resistedArrest: false }),
    Object.freeze({ id: 'exile_alert', category: 'exile_alert', subtype: 'exile_alert', subMode: '', targetKind: '', stageBackdrop: 'forest', durationFrames: 150, hasActorB: true, weaponUsed: 'none', verdict: 'EXILE SPOTTED!', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'affair_jealous_brawl', category: 'affair_exposed', subtype: 'affair_exposed', subMode: 'jealous_brawl', targetKind: '', stageBackdrop: 'wood_cabin', durationFrames: 150, hasActorB: true, weaponUsed: 'wood_club', verdict: '', discipline: '', clanName: '', isMutual: true, resistedArrest: false }),
    Object.freeze({ id: 'apprehension_resisted', category: 'apprehension', subtype: 'apprehension', subMode: '', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 165, hasActorB: true, weaponUsed: 'watch_baton', verdict: '', discipline: '', clanName: '', isMutual: true, resistedArrest: true }),
    // Lethal / Ambush
    Object.freeze({ id: 'murder_ambush', category: 'murder', subtype: 'murder', subMode: 'ambush', targetKind: '', stageBackdrop: 'forest', durationFrames: 155, hasActorB: true, weaponUsed: 'iron_blade', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'murder_passion', category: 'murder', subtype: 'murder', subMode: 'crime_of_passion', targetKind: '', stageBackdrop: 'wood_cabin', durationFrames: 155, hasActorB: true, weaponUsed: 'stone_axe', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'execution', category: 'execution', subtype: 'execution', subMode: '', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 160, hasActorB: true, weaponUsed: 'none', verdict: 'JUSTICE DROPPED!', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'divine_smite', category: 'divine_smite', subtype: 'divine_smite', subMode: '', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 150, hasActorB: false, weaponUsed: 'none', verdict: 'SMITTEN!', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'affair_crime_of_passion', category: 'affair_exposed', subtype: 'affair_exposed', subMode: 'crime_of_passion', targetKind: '', stageBackdrop: 'wood_cabin', durationFrames: 155, hasActorB: true, weaponUsed: 'stone_axe', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    // Betrayal / Domestic / Mediation
    Object.freeze({ id: 'affair_caught_indoors', category: 'affair_exposed', subtype: 'affair_exposed', subMode: 'caught_indoors', targetKind: '', stageBackdrop: 'wood_cabin', durationFrames: 155, hasActorB: true, weaponUsed: 'none', verdict: 'BOND SHATTERED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'affair_doorstep_eviction', category: 'affair_exposed', subtype: 'affair_exposed', subMode: 'doorstep_eviction', targetKind: '', stageBackdrop: 'homestead_yard', durationFrames: 155, hasActorB: true, weaponUsed: 'none', verdict: 'EVICTED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'marriage', category: 'marriage', subtype: 'marriage', subMode: '', targetKind: '', stageBackdrop: 'wood_cabin', durationFrames: 150, hasActorB: true, weaponUsed: 'none', verdict: 'HEARTH UNION', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'peacemaker_mediation', category: 'peacemaker_mediation', subtype: 'peacemaker_mediation', subMode: '', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 150, hasActorB: true, weaponUsed: 'none', verdict: 'TRUCE RESTORED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'brawl_breakup', category: 'peacemaker_mediation', subtype: 'brawl_breakup', subMode: 'brawl_breakup', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 150, hasActorB: true, hasActorC: true, weaponUsed: 'none', verdict: 'TRUCE RESTORED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    // Arson
    Object.freeze({ id: 'arson_wall', category: 'arson', subtype: 'wall_arson', subMode: 'arson', targetKind: 'wood_wall', stageBackdrop: 'homestead_yard', durationFrames: 155, hasActorB: true, weaponUsed: 'wood_torch', verdict: 'BLAZE IGNITED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'arson_rack', category: 'arson', subtype: 'rack_arson', subMode: 'arson', targetKind: 'rack', stageBackdrop: 'homestead_yard', durationFrames: 155, hasActorB: false, weaponUsed: 'wood_torch', verdict: 'BLAZE IGNITED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'arson_brush', category: 'arson', subtype: 'brush_arson', subMode: 'arson', targetKind: 'brush', stageBackdrop: 'town_plaza', durationFrames: 155, hasActorB: false, weaponUsed: 'wood_torch', verdict: 'BLAZE IGNITED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'arson_cult_pyre', category: 'arson', subtype: 'cult_pyre', subMode: 'cult_pyre', targetKind: 'cult_pyre', stageBackdrop: 'forest', durationFrames: 155, hasActorB: false, weaponUsed: 'wood_torch', verdict: 'RITUAL PYRE', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    // Law & Gaol
    Object.freeze({ id: 'pursuit_arrest', category: 'pursuit', subtype: 'pursuit', subMode: 'arrest_chase', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 150, hasActorB: true, weaponUsed: 'watch_baton', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'pursuit_manhunt', category: 'pursuit', subtype: 'pursuit', subMode: 'manhunt', targetKind: '', stageBackdrop: 'forest', durationFrames: 150, hasActorB: false, weaponUsed: 'watch_baton', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'apprehension', category: 'apprehension', subtype: 'apprehension', subMode: '', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 165, hasActorB: true, weaponUsed: 'watch_baton', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'imprisoned_gaol', category: 'imprisoned', subtype: 'gaol_lockup', subMode: 'gaol', targetKind: '', stageBackdrop: 'stone_gaol', durationFrames: 165, hasActorB: true, weaponUsed: 'watch_baton', verdict: 'TOWN JAIL', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'imprisoned_remand', category: 'imprisoned', subtype: 'gaol_remand', subMode: 'remand', targetKind: '', stageBackdrop: 'stone_gaol', durationFrames: 165, hasActorB: true, weaponUsed: 'watch_baton', verdict: 'REMANDED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'imprisoned_pillory', category: 'imprisoned', subtype: 'pillory_stocks', subMode: 'pillory', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 155, hasActorB: true, weaponUsed: 'watch_baton', verdict: 'PUBLIC STOCKS', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'pillory_pelting', category: 'pillory_pelting', subtype: 'pillory_pelting', subMode: '', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 155, hasActorB: true, weaponUsed: 'rotten_tomato', verdict: 'STOCKS PELTING', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    // Theft / Sabotage / Poaching
    Object.freeze({ id: 'larder_theft_stealth', category: 'theft', subtype: 'larder_theft', subMode: 'stealth', targetKind: '', stageBackdrop: 'wood_cabin', durationFrames: 165, hasActorB: true, weaponUsed: 'stolen_loot', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'larder_theft_spotted', category: 'theft', subtype: 'larder_theft', subMode: 'spotted', targetKind: '', stageBackdrop: 'wood_cabin', durationFrames: 165, hasActorB: true, weaponUsed: 'stolen_loot', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'trap_raid', category: 'theft', subtype: 'trap_raid', subMode: 'trap_raid', targetKind: '', stageBackdrop: 'riverbank', durationFrames: 165, hasActorB: false, weaponUsed: 'silver_fish', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'mugging', category: 'theft', subtype: 'mugging', subMode: 'mugging', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 150, hasActorB: true, weaponUsed: 'wood_club', verdict: '', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'poaching', category: 'poaching', subtype: 'poaching', subMode: 'spotted', targetKind: '', stageBackdrop: 'homestead_yard', durationFrames: 150, hasActorB: true, weaponUsed: 'hunting_bow', verdict: 'ILLEGAL POACHING', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'turf_sabotage_wall', category: 'sabotage', subtype: 'turf_sabotage', subMode: 'wall_smash', targetKind: 'wood_wall', stageBackdrop: 'homestead_yard', durationFrames: 155, hasActorB: true, weaponUsed: 'stone_axe', verdict: 'TURF SABOTAGE', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'turf_sabotage_crate', category: 'sabotage', subtype: 'turf_sabotage', subMode: 'crate_smash', targetKind: 'wood_crate', stageBackdrop: 'homestead_yard', durationFrames: 155, hasActorB: true, weaponUsed: 'stone_axe', verdict: 'TURF SABOTAGE', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'blighted_ration', category: 'sabotage', subtype: 'blighted_ration', subMode: 'blighted_ration', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 150, hasActorB: true, weaponUsed: 'tainted_ration', verdict: 'BLIGHTED RATION', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    // Politics / Civic / Craft
    Object.freeze({ id: 'election', category: 'election', subtype: 'election', subMode: '', targetKind: '', stageBackdrop: 'moot_hall', durationFrames: 165, hasActorB: true, weaponUsed: 'gavel', verdict: 'MAYOR ELECTED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'tribunal_guilty', category: 'tribunal', subtype: 'tribunal', subMode: '', targetKind: '', stageBackdrop: 'moot_hall', durationFrames: 160, hasActorB: true, weaponUsed: 'gavel', verdict: 'IMPRISONMENT', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'tribunal_acquitted', category: 'tribunal', subtype: 'tribunal', subMode: '', targetKind: '', stageBackdrop: 'moot_hall', durationFrames: 160, hasActorB: true, weaponUsed: 'gavel', verdict: 'ACQUITTED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'charter_vote_passed', category: 'charter_vote', subtype: 'charter_vote', subMode: '', targetKind: '', stageBackdrop: 'moot_hall', durationFrames: 150, hasActorB: true, weaponUsed: 'gavel', verdict: 'PASSED (4.0 vs 1.0)', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'charter_vote_rejected', category: 'charter_vote', subtype: 'charter_vote', subMode: '', targetKind: '', stageBackdrop: 'moot_hall', durationFrames: 150, hasActorB: true, weaponUsed: 'gavel', verdict: 'REJECTED (1.0 vs 3.0)', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'clan_founded', category: 'clan_founded', subtype: 'clan_founded', subMode: 'first_banner', targetKind: '', stageBackdrop: 'moot_hall', durationFrames: 165, hasActorB: true, weaponUsed: 'none', verdict: 'CLAN FOUNDED', discipline: '', clanName: 'Iron Hearth', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'clan_counter_pact', category: 'clan_founded', subtype: 'clan_founded', subMode: 'counter_pact', targetKind: '', stageBackdrop: 'moot_hall', durationFrames: 165, hasActorB: true, weaponUsed: 'iron_blade', verdict: 'COUNTER-PACT FORMED', discipline: '', clanName: 'Sun Stone', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'eureka', category: 'eureka', subtype: 'eureka_blacksmith', subMode: '', targetKind: '', stageBackdrop: 'wood_cabin', durationFrames: 150, hasActorB: false, weaponUsed: 'smith_hammer', verdict: 'BLACKSMITH', discipline: 'Blacksmith', clanName: '', isMutual: false, resistedArrest: false }),
    // Forensics
    Object.freeze({ id: 'coroner_autopsy', category: 'forensics', subtype: 'coroner_autopsy', subMode: 'autopsy', targetKind: '', stageBackdrop: 'stone_morgue', durationFrames: 155, hasActorB: true, weaponUsed: 'lantern', verdict: 'AUTOPSY FILED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'coroner_overruled', category: 'forensics', subtype: 'coroner_overruled', subMode: 'coroner_overruled', targetKind: '', stageBackdrop: 'stone_morgue', durationFrames: 155, hasActorB: true, weaponUsed: 'magnifying_glass', verdict: 'AUTOPSY OVERRULED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'crime_scene_clue', category: 'forensics', subtype: 'crime_scene_clue', subMode: 'sleuth', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 150, hasActorB: true, weaponUsed: 'magnifying_glass', verdict: 'PROOF ANCHORED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'occult_sigil', category: 'forensics', subtype: 'occult_sigil', subMode: 'sigil', targetKind: '', stageBackdrop: 'forest', durationFrames: 150, hasActorB: false, weaponUsed: 'lantern', verdict: 'OCCULT SIGIL', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'informant_flipped', category: 'forensics', subtype: 'informant_flipped', subMode: 'informant', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 155, hasActorB: true, weaponUsed: 'ballot_scroll', verdict: 'CONSPIRACY LEAD', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    // Underworld
    Object.freeze({ id: 'extortion', category: 'extortion', subtype: 'extortion', subMode: '', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 160, hasActorB: true, weaponUsed: 'watch_baton', verdict: 'EXTORTION', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'witness_intimidated', category: 'underworld', subtype: 'witness_intimidated', subMode: 'intimidation', targetKind: '', stageBackdrop: 'town_plaza', durationFrames: 155, hasActorB: true, weaponUsed: 'watch_baton', verdict: 'SILENCED', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'cult_vigil', category: 'underworld', subtype: 'cult_vigil', subMode: 'cult_vigil', targetKind: '', stageBackdrop: 'forest', durationFrames: 150, hasActorB: false, weaponUsed: 'wood_torch', verdict: 'CULT VIGIL', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'council_bribe', category: 'underworld', subtype: 'council_bribe', subMode: 'bribe', targetKind: '', stageBackdrop: 'moot_hall', durationFrames: 150, hasActorB: true, weaponUsed: 'none', verdict: 'COUNCIL BRIBE', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'contraband_fenced', category: 'underworld', subtype: 'contraband_fenced', subMode: 'contraband', targetKind: '', stageBackdrop: 'forest', durationFrames: 150, hasActorB: false, weaponUsed: 'none', verdict: 'CONTRABAND', discipline: '', clanName: '', isMutual: false, resistedArrest: false }),
    Object.freeze({ id: 'black_market_poison', category: 'black_market_poison', subtype: 'black_market_poison', subMode: '', targetKind: '', stageBackdrop: 'forest', durationFrames: 155, hasActorB: true, weaponUsed: 'poison_vial', verdict: 'BLACK MARKET', discipline: '', clanName: '', isMutual: false, resistedArrest: false })
  ]);

  Sim.DVR = {
    isFullGridRetired: true,
    MAX_VIGNETTES,
    EVENT_ROSTER,
    resolveSubtype,
    resolveBadgeText,
    resolveTargetProp,
    resolveAnimVariant,
    formatWeaponDisplayName,
    recordVignette,
    pickTraitBark,
    getAll,
    getById,
    getByTick,
    getLatest,
    getCount: () => _count,
    getPrevNext,
    reset,
    onVignetteAdded: null,
    // Safe legacy compatibility stubs (full-grid DVR retired in v2.2.0b)
    isReplaying: false,
    isPlaying: false,
    replaySpeed: 1,
    currentSeq: 0,
    recordTick() {},
    onTileChange() {},
    recordEvent() {},
    exitReplay() { return null; },
    getRange() { return { count: 0, minSeq: 0, maxSeq: 0, minTick: 0, maxTick: 0 }; },
    getMinTick() { return 0; },
    getEventsInRange() { return []; },
    getNearestEvent() { return null; }
  };
})();
