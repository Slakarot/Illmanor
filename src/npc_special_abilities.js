// src/npc_special_abilities.js — v3.5.0: 50 Valley Gate Special Guests & Modular Signature Ability Hooks
// Zero overhead when no Special Guests are present (early O(1) bailout on world._activeGuestCount === 0).
window.Sim = window.Sim || {};

(() => {
  'use strict';

  const mkGuest = (id, name, isFemale, traits, calling, abilityId, abilityName, hookGroup, abilityDesc, gateBlurb, opts = null) => {
    const g = {
      id,
      name,
      isFemale: isFemale ? 1 : 0,
      traits: Object.freeze(traits),
      calling: calling || 'Villager',
      aspiringGenius: (opts && opts.aspiringGenius) || '',
      bonusItems: (opts && opts.bonusItems) ? Object.freeze(opts.bonusItems) : null,
      gateBlurb,
      signatureAbility: Object.freeze({
        id: abilityId,
        name: abilityName,
        hookGroup,
        desc: abilityDesc
      })
    };
    return Object.freeze(g);
  };

  const SPECIAL_GUESTS = Object.freeze([
    mkGuest('theodore_mundy', 'Theodore Mundy', 0, ['bloodthirsty', 'silver_tongued', 'gossip'], 'Villager',
      'charming_alibi', 'Charming Alibi', 'crime',
      'Only targets female villagers; witnesses are 50% less likely to report him and he deflects tribunal blame.',
      'A charming wanderer with a winning smile and suspiciously clean boots.'),
    mkGuest('deuce_lane', 'Deuce Lane', 0, ['night_owl', 'brawler', 'inquisitor', 'iron_hide'], 'Villager',
      'nocturnal_vigilante', 'Nocturnal Vigilante', 'crime',
      'At night, intercepts nearby thefts and extortion and brawls culprits without needing to be a Guard (+Marks).',
      'A brooding night-walker muttering about justice in dark alleys.'),
    mkGuest('michelle_yaxson', 'Michelle Yaxson', 0, ['festive', 'silver_tongued', 'fleet_footed'], 'Entertainer',
      'king_of_pop', 'King of Pop', 'aura',
      'Draws crowds at the Plaza and Mead Hall for big Fun/Festive boosts with a signature moonwalk animation.',
      'Arrives gliding backward down the gravel road in a single gleaming glove.'),
    mkGuest('gordie_hamsey', 'Gordie Hamsey', 0, ['smokemaster', 'workaholic', 'brawler'], 'Provisioner',
      'its_raw', "It's Raw!", 'work',
      'Boosts nearby Provisioners\' curing/food speed by +35%, causing a minor mood dip from yelling.',
      'Already furious about the seasoning before stepping past the gate.'),
    mkGuest('morgan_deckstur', 'Morgan Deckstur', 0, ['bloodthirsty', 'inquisitor', 'cold_blooded'], 'Gravetender',
      'the_code', 'The Code', 'crime',
      'Targets only confirmed criminals, Syndicate members, or murderers, leaving minimal forensic evidence.',
      'Polite, meticulous, and carrying far too many clean linen rolls.'),
    mkGuest('tosark', 'Tosark', 0, ['brawler', 'iron_hide', 'vengeful', 'stoic'], 'Hunter',
      'spartan_rage', 'Spartan Rage', 'combat',
      'Heavy melee damage (1.6x), never flees when injured, and immune to Divine, Quizzle, and Dark Smite.',
      'A scarred mountain giant dragging a battle-worn iron axe.',
      { bonusItems: { tool: 'iron_axe', rations: 3 } }),
    mkGuest('shirley_combs', 'Shirley Combs', 1, ['inquisitor', 'paranoid', 'stoic'], 'Watchman',
      'elementary', 'Elementary', 'crime',
      'Cracks unsolved crime investigations at 2x speed when passing near the scene.',
      'Counts every cobble and mud speck on your boots before saying hello.',
      { aspiringGenius: 'Sleuth' }),
    mkGuest('geoff_mahdur', 'Geoff Mahdur', 0, ['bloodthirsty', 'recluse', 'cold_blooded', 'hoarder'], 'Villager',
      'grim_hoarder', 'Grim Hoarder', 'crime',
      'Immune to corpse/rot Psyche loss; can haul corpses and hide them indoors (hiddenByGuest) until discovered by law.',
      'Quiet loner asking for a cellar with sturdy locks and no windows.'),
    mkGuest('lark_dent', 'Lark Dent', 0, ['iron_hide', 'caretaker', 'frostborn', 'fleet_footed'], 'Watchman',
      'man_of_steel', 'Man of Steel', 'survival',
      'Heavy resistance to combat, cold, and fire; rushes to douse blazes faster than ordinary villagers.',
      'Mild-mannered scribe whose shoulders seem carved from valley granite.'),
    mkGuest('kane_deckerd', 'Kane Deckerd', 0, ['stoic', 'caretaker', 'gossip'], 'Hearth Priest',
      'stay_awhile', 'Stay Awhile & Listen', 'social',
      'Teaches survival/trauma knowledge at 2.5x speed around hearths, occasionally putting listeners to sleep.',
      'Old scholar carrying heavy scrolls and a dangerously soothing voice.'),
    mkGuest('cash_etchem', 'Cash Etchem', 0, ['pathfinder', 'fleet_footed', 'caretaker', 'loyal'], 'Villager',
      'gotta_catch', "Gotta Catch 'Em All", 'social',
      'Unlocks the village-wide Pet Companion system while alive in the valley (1 per villager, 8 total).',
      'Determined beast-tamer tossing painted acorns at every deer in sight.'),
    mkGuest('cub_stoves', 'Cub Stoves', 0, ['pathfinder', 'ascetic', 'frostborn', 'stoic'], 'Hunter',
      'improvise_adapt', 'Improvise, Adapt', 'survival',
      'Immune to food rot, 30% slower winter Warmth/Hunger decay, and brews dubious "lemonade" at the Mead Hall.',
      'Claims he crossed the ridge drinking only boiled pine needles and "lemonade".'),
    mkGuest('james_jonah', 'James Jonah', 0, ['zealot', 'silver_tongued', 'gossip'], 'Hearth Priest',
      'fanatic_charisma', 'Fanatic Charisma', 'social',
      '2x Cult recruitment speed in a coven; fellow cultists are much harder for Guards and Sleuths to flip.',
      'Speaks in warm, hypnotic cadences that linger longer than they should.'),
    mkGuest('pete_driver', 'Pete Driver', 0, ['fleet_footed', 'caretaker', 'inquisitor', 'loyal'], 'Watchman',
      'danger_sense', 'Danger Sense', 'crime',
      'Dodges the first ambush/theft near him and plants odd-substance snares at Syndicate/Cult HQs.',
      'Fidgety courier whose boots somehow never touch the ground.'),
    mkGuest('thomas_quizzle', 'Thomas Quizzle', 0, ['doomsayer', 'silver_tongued', 'paranoid'], 'Villager',
      'heir_of_whispers', 'Heir of Whispers', 'social',
      'Accelerates Secret Society formation and wields a personal Divine Smite on a 12–15 day cooldown.',
      'Pale aristocrat smiling softly as he whispers toward the shadows.'),
    mkGuest('nicole_bellis', 'Nicole Bellis', 1, ['stoic', 'loyal', 'brawler', 'iron_hide'], 'Villager',
      'hardened_survivor', 'Hardened Survivor', 'combat',
      'Immune to violence Psyche snaps, hits harder defending friends, and unlocks the Timber Bowling Lane.',
      'Tough-as-nails drifter carrying a heavy maple ball and a fierce glare.'),
    mkGuest('monsieur_g', 'Monsieur G', 0, ['caretaker', 'stoic', 'loyal', 'master_mason'], 'Mason',
      'for_those_who_come', 'For Those Who Come After', 'work',
      'Boosts nearby morale and invents the Lightning Prosthetic for Guards to stun criminals in combat.',
      'One-armed artificer sketching crackling brass gears in the mud.'),
    mkGuest('stroud_clyfe', 'Stroud Clyfe', 0, ['stoic', 'brawler', 'loyal', 'iron_hide'], 'Watchman',
      'limit_break', 'Limit Break', 'combat',
      'Escalating combat damage as HP drops, unleashing a devastating strike below 50% HP.',
      'Quiet mercenary hauling an absurdly broad iron blade across one shoulder.',
      { bonusItems: { tool: 'iron_blade', rations: 2 } }),
    mkGuest('laura_loft', 'Laura Loft', 1, ['pathfinder', 'fleet_footed', 'salvager'], 'Hunter',
      'relic_hunter', 'Relic Hunter', 'work',
      'Excavates random unlocked-frontier relic holes for bonus stone, iron ore, or Civic Marks.',
      'Arrives with coiled rope, muddy boots, and a map to something buried.'),
    mkGuest('jake_firm', 'Jake Firm', 0, ['night_owl', 'inquisitor', 'stoic', 'fleet_footed'], 'Watchman',
      'tactical_espionage', 'Tactical Espionage', 'crime',
      'Disguises himself as a wooden crate at night to scout Syndicate/Cult vigils; pops a ! alert if spotted.',
      'Wait—was that supply crate moving toward the gate just now?'),
    mkGuest('wilt_blanco', 'Wilt Blanco', 0, ['workaholic', 'paranoid', 'covetous'], 'Healer',
      'blue_sky', 'Blue Sky', 'work',
      'Brews double-potency tonics and draughts at the Apothecary with a slight paranoia spike.',
      'Precise chemist swearing his pale blue salves are "99% pure".',
      { aspiringGenius: 'Alchemist' }),
    mkGuest('sivle_peselry', 'Sivle Peselry', 0, ['festive', 'silver_tongued', 'caretaker'], 'Entertainer',
      'heartbreak_hotel', 'Heartbreak Hotel', 'social',
      'Doubles nearby courtship/romance success rates and turns Mead Hall visits into major morale boosts.',
      'Strums a lopsided lute with velvet cuffs and an unmistakable swagger.'),
    mkGuest('gerald_rivera', 'Gerald Rivera', 0, ['stoic', 'iron_hide', 'pathfinder', 'brawler'], 'Hunter',
      'monster_slayer', 'Monster Slayer', 'combat',
      'Massive combat bonus vs. wildlife/poachers/raiders, rot resistance, and occasionally triggers Toss Coin.',
      'White-haired tracker carrying silvered oil and a weathered blade.',
      { bonusItems: { tool: 'iron_blade', herbs: 2 } }),
    mkGuest('sal_aire', 'Sal Aire', 0, ['caretaker', 'loyal', 'festive', 'iron_hide'], 'Watchman',
      'praise_the_sun', 'Praise the Sun', 'aura',
      'Radiates daytime warmth and morale aura boosting nearby villagers\' Fun and cold resistance.',
      'Cheery knight staring boldly into the noon sky with arms flung wide.'),
    mkGuest('chuck_mason', 'Chuck Mason', 0, ['zealot', 'silver_tongued', 'master_mason'], 'Mason',
      'helter_skelter', 'Helter Skelter', 'social',
      'Supercharges Cult recruitment and charisma sway around night bonfires.',
      'Barefoot mystic promising grand stone halls and wild midnight songs.'),
    mkGuest('stony_tark', 'Stony Tark', 0, ['workaholic', 'silver_tongued', 'master_mason'], 'Mason',
      'genius_inventor', 'Genius Inventor', 'work',
      'Accelerates Eureka/mentorship progress for himself and nearby workers; crafts tools faster.',
      'Already redesigning the valley\'s gate hinges in his head.',
      { aspiringGenius: 'Blacksmith' }),
    mkGuest('charles_ironsr', 'Charles Ironsr', 0, ['brawler', 'iron_hide', 'stoic', 'loyal'], 'Watchman',
      'roundhouse', 'Roundhouse', 'combat',
      'Unarmed brawls hit as hard as an Iron Blade; cannot be knocked out in a 1v1 tavern fight.',
      'Bearded ranger whose stare alone makes tavern stools stop creaking.'),
    mkGuest('steph_winir', 'Steph Winir', 0, ['caretaker', 'green_thumb', 'pathfinder', 'peacemaker'], 'Grove Tender',
      'wildlife_whisperer', 'Wildlife Whisperer', 'aura',
      'Wild game never flees or attacks him; calms nearby wildlife and prevents crop raids.',
      'Approaches the gate chatting warmly to a suspicious forest boar.'),
    mkGuest('robert_rass', 'Robert Rass', 0, ['pacifist', 'caretaker', 'green_thumb', 'festive'], 'Grove Tender',
      'happy_accidents', 'Happy Little Accidents', 'aura',
      'Passive calming aura that drains Anxiety/Paranoia and restores Psyche for nearby workers.',
      'Hums softly, admiring every crooked pine along the valley wall.'),
    mkGuest('andrew_bonfire', 'Andrew Bonfire', 0, ['master_mason', 'workaholic', 'iron_hide', 'stoic'], 'Mason',
      'master_smith', 'Master Smith', 'work',
      'Forges higher-damage weapons and tougher armor with less ore waste.',
      'Giant smith rhythmic as an anvil chime, dusted thick with soot.',
      { aspiringGenius: 'Blacksmith' }),
    mkGuest('john_darksoul', 'John Darksoul', 0, ['stoic', 'iron_hide', 'pathfinder'], 'Hunter',
      'refuse_to_hollow', 'Refuse to Hollow', 'survival',
      '90% chance to revive on non-anvil death, decaying by 10% per revive (90% -> 80% -> 70%...).',
      'Weary knight who keeps muttering about embers and stubbornly refusing to quit.'),
    mkGuest('ivy_nox', 'Ivy Nox', 1, ['green_thumb', 'recluse', 'vengeful'], 'Grove Tender',
      'green_thumb_aura', 'Green Thumb', 'aura',
      'Nearby berry bushes and crops grow/ripen faster, but she holds instant grudges against tree-choppers.',
      'Wild vines curl lovingly around her boots as she eyes your woodpile.'),
    mkGuest('bill_bobber', 'Bill Bobber', 0, ['master_mason', 'workaholic', 'caretaker', 'festive'], 'Mason',
      'can_we_fix_it', 'Can We Fix It?', 'work',
      '2x construction and repair speed on any structure he works on.',
      'Optimistic builder wearing a bright yellow knit cap and a tool belt.'),
    mkGuest('raul_bunion', 'Raul Bunion', 0, ['iron_hide', 'workaholic', 'pathfinder', 'frostborn'], 'Grove Tender',
      'timber_giant', 'Timber Giant', 'work',
      'Chops trees at 2.5x speed and carries double timber capacity per haul.',
      'A towering lumberjack whose footsteps rattle every tin cup in the square.',
      { bonusItems: { tool: 'iron_axe', wood: 4 } }),
    mkGuest('gent_a_forth_vii', 'Gent A. Forth VII', 0, ['bloodthirsty', 'cold_blooded', 'stoic'], 'Villager',
      'silent_assassin', 'Silent Assassin', 'crime',
      'Leaves zero physical evidence on his first murder, forcing Sleuths to rely on rumors or witnesses.',
      'Immaculate coat, shaved head, and eyes that never stop scanning exits.'),
    mkGuest('johnathan_goldfoot', 'Johnathan Goldfoot', 0, ['brawler', 'vengeful', 'silver_tongued'], 'Entertainer',
      'burn_it_down', 'Burn It Down', 'social',
      'Passively erodes Council approval and sparks tavern brawls against officials while lifting rebel Fun.',
      'Rebellious bard grinning sideways at the Town Hall charter board.'),
    mkGuest('greg_shelter', 'Greg Shelter', 0, ['inquisitor', 'workaholic', 'cold_blooded'], 'Healer',
      'diagnostic_genius', 'Diagnostic Genius', 'survival',
      'Dying villagers enter Death\'s Door for a 2x-heal rescue window; 3 fellows perform non-lethal diagnostic break-ins.',
      'Limping genius who insults three strangers before saving the fourth.'),
    mkGuest('jorge_bathless', 'Jorge Bathless', 0, ['stoic', 'peacemaker', 'caretaker', 'loyal'], 'Hearth Priest',
      'first_citizen', 'First Citizen', 'social',
      'Always seated as Mayor during Council elections while alive (normal elections resume cleanly if gone), plus stability aura.',
      'Arrives with unshakeable gravitas and an entire valley nodding along.'),
    mkGuest('bennie_sandy', 'Bennie Sandy', 0, ['caretaker', 'peacemaker', 'gossip', 'ascetic'], 'Hearth Priest',
      'wealth_redistribution', 'Wealth Redistribution', 'social',
      'Exposes corrupt Syndicate/Cult leaders in Council or Sector roles and nudges hoarders to share surplus.',
      'Fiery elder waving mittens at every oversized Manor stone wall.'),
    mkGuest('gwyneth_sindere', 'Gwyneth Sindere', 1, ['stoic', 'zealot', 'frostborn'], 'Hearth Priest',
      'link_the_fire', 'Link the Fire', 'aura',
      'Doubles nearby hearth/bonfire fuel duration and marks the Cemetery with a Darksign (max 3 undead commonfolk).',
      'Ash-dusted keeper tending a pale ember that refuses to cool.'),
    mkGuest('lady_azul', 'Lady Azul', 1, ['pyromaniac', 'cold_blooded', 'silver_tongued', 'brawler'], 'Villager',
      'blue_flame', 'Blue Flame', 'aura',
      'Arson fires burn and spread faster; ruthless aura accelerates nearby workers while spiking Anxiety.',
      'Regal prodigy watching the brazier burn far too intently.'),
    mkGuest('cooper_sky', 'Cooper Sky', 0, ['covetous', 'fleet_footed', 'silver_tongued', 'night_owl'], 'Villager',
      'master_thief', 'Master Thief', 'crime',
      'Steals from depots and rivals with high stealth evasion and slips away before brawls start.',
      'Light-footed rogue whose fingers leave a purse lighter after a handshake.'),
    mkGuest('rob_wood', 'Rob Wood', 0, ['poacher', 'fleet_footed', 'caretaker', 'loyal'], 'Hunter',
      'steal_from_rich', 'Steal from the Rich', 'crime',
      'Skims surplus rations and Marks from wealthy Stone Manors and delivers them quietly to the poorest.',
      'Cheerful outlaw in forest green whistling beside a quiver of ash arrows.'),
    mkGuest('clay_tonne', 'Clay Tonne', 0, ['poacher', 'brawler', 'iron_hide', 'cold_blooded'], 'Hunter',
      'big_game_poacher', 'Big Game Poacher', 'work',
      'Hunts wild game at 2x speed/yield, ignoring conservation limits and drawing instant Grove Tender grudges.',
      'Grim hunter draped in pelts, unimpressed by anyone\'s hunting rules.',
      { bonusItems: { tool: 'iron_blade', smokedMeat: 2 } }),
    mkGuest('elver_spud', 'Elver Spud', 0, ['poacher', 'paranoid', 'glutton'], 'Hunter',
      'wabbit_season', 'Wabbit Season', 'work',
      'Hunts wild game relentlessly with a comical misfire chance that spooks wildlife or causes minor scrapes.',
      'Shh—be vewy, vewy quiet! He claims he saw tracks near the gate.'),
    mkGuest('mick_taisin', 'Mick Taisin', 0, ['brawler', 'iron_hide', 'fleet_footed'], 'Villager',
      'knockout_punch', 'Knockout Punch', 'combat',
      'First strike in a brawl/fight has a high chance to instantly end the bout and send the opponent running.',
      'Compact heavyweight bouncing on his toes, shadow-boxing the gatepost.'),
    mkGuest('tina_trapheart', 'Tina Trapheart', 1, ['caretaker', 'loyal', 'iron_hide', 'festive'], 'Tavernkeep',
      'tavern_bouncer', 'Tavern Bouncer', 'social',
      'Breaks up Mead Hall brawls effortlessly and boosts patron Fun and morale indoors.',
      'Former prizefighter looking for a noisy hall to keep civil.'),
    mkGuest('veruses_panes', 'Veruses Panes', 0, ['recluse', 'stoic', 'cold_blooded', 'workaholic'], 'Healer',
      'half_blood_brewer', 'Half-Blood Brewer', 'work',
      'Brews tonics/draughts with 30% less herb cost and higher potency, though villagers naturally distrust him.',
      'Sallow, severe brewer whose scribbled margins smell faintly of bitterroot.',
      { aspiringGenius: 'Alchemist' }),
    mkGuest('perry_celsius', 'Perry Celsius', 0, ['workaholic', 'inquisitor', 'stoic'], 'Healer',
      'father_of_toxicology', 'Father of Toxicology', 'survival',
      'Immune to spoiled food and alchemical side effects; extracts extra poultices/tonics per herb batch.',
      'Carries glass vials labelled strictly in neat Latin doses.',
      { aspiringGenius: 'Alchemist' }),
    mkGuest('larry_pox', 'Larry Pox', 0, ['workaholic', 'caretaker', 'doomsayer'], 'Healer',
      'tough_love', 'Tough Love', 'social',
      'Rapidly mentors junior Healers and speeds recovery while occasionally barking insults that dip Fun.',
      'Blunt physician who declares the village clinic "tragically understaffed".')
  ]);

  const SPECIAL_GUEST_MAP = Object.create(null);
  for (let i = 0; i < SPECIAL_GUESTS.length; i++) {
    SPECIAL_GUEST_MAP[SPECIAL_GUESTS[i].id] = SPECIAL_GUESTS[i];
  }

  function getGuestDef(idOrNpc) {
    if (!idOrNpc) return null;
    if (typeof idOrNpc === 'string') return SPECIAL_GUEST_MAP[idOrNpc] || null;
    if (idOrNpc.specialGuestId) return SPECIAL_GUEST_MAP[idOrNpc.specialGuestId] || null;
    return null;
  }

  function getSignatureAbility(idOrNpc) {
    const g = getGuestDef(idOrNpc);
    return g ? g.signatureAbility : null;
  }

  function isGuestIncapacitated(npc, world) {
    if (!npc || !world) return false;
    return Boolean((npc.incapacitatedUntil || 0) > (world.tickCount || 0));
  }

  function isGuestActive(npc, world) {
    if (!npc || !npc.alive || !npc.isSpecialGuest || npc.isOffMap || npc.isExiled || npc.isImprisoned) return false;
    if (world && isGuestIncapacitated(npc, world)) return false;
    return true;
  }

  function refreshActiveGuests(world, npcs) {
    if (!world) return 0;
    const list = world._activeGuests || (world._activeGuests = []);
    const byId = world._activeGuestById || (world._activeGuestById = Object.create(null));
    if (world._activeGuestTick === world.tickCount && world._activeGuestCount !== undefined) {
      return world._activeGuestCount;
    }
    for (let i = 0; i < list.length; i++) {
      const prev = list[i];
      if (prev && prev.specialGuestId) byId[prev.specialGuestId] = null;
    }
    list.length = 0;
    const roster = npcs || world._npcsRef;
    if (roster) {
      for (let i = 0; i < roster.length; i++) {
        const n = roster[i];
        if (!n || !n.isSpecialGuest || !n.specialGuestId) continue;
        if (!isGuestActive(n, world)) continue;
        list.push(n);
        byId[n.specialGuestId] = n;
      }
    }
    world._activeGuestCount = list.length;
    world._activeGuestTick = world.tickCount;
    return list.length;
  }

  function getActiveGuest(world, guestId, npcs = null) {
    if (!world || !guestId) return null;
    refreshActiveGuests(world, npcs);
    return (world._activeGuestById && world._activeGuestById[guestId]) || null;
  }

  function pickUnseenSpecialGuest(world, npcs = null) {
    if (!world) return null;
    if (!world.seenSpecialGuests) world.seenSpecialGuests = Object.create(null);
    const seen = world.seenSpecialGuests;
    let availCount = 0;
    for (let i = 0; i < SPECIAL_GUESTS.length; i++) {
      if (!seen[SPECIAL_GUESTS[i].id]) availCount++;
    }
    if (availCount === 0) return null;
    let pickIdx = Math.floor(Math.random() * availCount);
    for (let i = 0; i < SPECIAL_GUESTS.length; i++) {
      const g = SPECIAL_GUESTS[i];
      if (seen[g.id]) continue;
      if (pickIdx <= 0) return g;
      pickIdx--;
    }
    return null;
  }

  function canGuestMarry(npc) {
    return !(npc && npc.isSpecialGuest);
  }

  function canGuestCourtTarget(npc, other) {
    if (!npc || !other) return false;
    if (!npc.isSpecialGuest && !other.isSpecialGuest) return true;
    // Solitary rule: Special Guests do not marry or romance — only Theodore Mundy approaches females for nefarious deeds
    if (npc.specialGuestId === 'theodore_mundy' && other.isFemale && !other.isSpecialGuest) return true;
    return false;
  }

  function onGuestSpawned(world, npc, npcs = null, log = null) {
    if (!world || !npc || !npc.isSpecialGuest) return;
    if (!world.seenSpecialGuests) world.seenSpecialGuests = Object.create(null);
    world.seenSpecialGuests[npc.specialGuestId] = true;
    world._activeGuestTick = -999;
    if (npc.specialGuestId === 'nicole_bellis') {
      world.unlockedBowlingProp = true;
      const emit = typeof log === 'function' ? log : world.log;
      if (emit) emit('SPECIAL UNLOCK: Nicole Bellis brought the Timber Bowling Lane blueprint to Civic & Fun!', 'life', { pos: [npc.x, npc.y], npcId: npc.id });
    } else if (npc.specialGuestId === 'john_darksoul') {
      npc._darksoulReviveChance = 0.90;
    } else if (npc.specialGuestId === 'cash_etchem') {
      const emit = typeof log === 'function' ? log : world.log;
      if (emit) emit('PET COMPANIONS UNLOCKED: While Cash Etchem lives in Illmanor, villagers may tame roaming wildlife!', 'life', { pos: [npc.x, npc.y], npcId: npc.id });
    } else if (npc.specialGuestId === 'greg_shelter') {
      assignGregFellows(world, npc, npcs || world._npcsRef || [], log);
    }
    if (world.council && npc.specialGuestId === 'jorge_bathless') {
      world.council.reeveId = npc.id;
      world.council.formed = true;
    }
    refreshActiveGuests(world, npcs || world._npcsRef);
  }

  // Global Murder Immunity ("The Anvil Kills All")
  function interceptLethalAttack(world, attacker, victim, motive = 'attack', npcs = null, log = null) {
    if (!victim || !victim.isSpecialGuest || !victim.alive) return false;
    // Sole exception: Tribunal Anvil Execution kills Special Guests permanently!
    if (victim.isCondemned || victim.wasCondemned || motive === 'execution') return false;
    const TICKS_PER_DAY = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const now = (world && world.tickCount) || 0;
    const incDaysTicks = 2 * TICKS_PER_DAY + Math.floor(Math.random() * (TICKS_PER_DAY + 1));
    victim.hp = 1;
    victim.poisonedTicks = 0;
    victim.incapacitatedUntil = Math.max(victim.incapacitatedUntil || 0, now + incDaysTicks);
    victim.hitFlash = 16;
    victim.stunTimer = 14;
    victim.combatTargetId = 0;
    victim.combatTimer = 0;
    victim.isNonLethalBrawl = false;
    victim._lethalFightTargetId = 0;
    victim.action = 'Recovering indoors (incapacitated)';
    if (victim.say) victim.say('Ugh... I need a couple days indoors!', 'danger', true);
    if (world) world._activeGuestTick = -999;

    const roster = npcs || (world && world._npcsRef) || [];
    for (let i = 0; i < roster.length; i++) {
      const o = roster[i];
      if (o && o.combatTargetId === victim.id) {
        o.combatTargetId = 0;
        o.combatTimer = 0;
        o._lethalFightTargetId = 0;
      }
    }

    const emit = typeof log === 'function' ? log : (world && world.log);
    if (world && attacker && attacker.id !== victim.id) {
      let witnessed = 0;
      let firstWit = null;
      for (let i = 0; i < roster.length; i++) {
        const w = roster[i];
        if (!w || !w.alive || w === attacker || w === victim || w.isOffMap || w.isSleeping || w.isImprisoned) continue;
        if ((Math.abs(w.x - victim.x) + Math.abs(w.y - victim.y)) <= 9) {
          witnessed++;
          if (!firstWit) firstWit = w;
          if (w.adjustTrust) w.adjustTrust(attacker.id, -0.90);
        }
      }
      if (world.stats) world.stats.attemptedMurders = (world.stats.attemptedMurders || 0) + 1;
      if (world.stampCrimeHeat) world.stampCrimeHeat(victim.x, victim.y, 'high');
      if (Sim.Logger) {
        Sim.Logger.record('CRIME', `ATTEMPTED MURDER: ${attacker.name} incapacitated Special Guest ${victim.name} (${motive})`, {
          subtype: 'attempted_murder_guest', attackerId: attacker.id, victimId: victim.id, motive, witnessed, pos: [victim.x, victim.y]
        }, world);
      }
      if (emit) {
        emit(`ATTEMPTED MURDER! ${attacker.name} struck down ${victim.name} (${motive}) — battered to 1 HP and incapacitated for 2–3 days!`, 'crime', { pos: [victim.x, victim.y], npcId: attacker.id });
      }
      if (witnessed > 0 && world.initiateGaolArrest && !attacker.isImprisoned && !attacker.inPillory) {
        world.initiateGaolArrest(attacker, 2, `attempted murder of ${victim.name}`, firstWit, roster, emit, { shortDetention: false });
      }
    } else if (emit) {
      emit(`INCAPACITATED! ${victim.name} barely survived (${motive}) and must recover indoors for 2–3 days.`, 'drama', { pos: [victim.x, victim.y], npcId: victim.id });
    }
    return true;
  }

  function tryJohnDarksoulRevive(npc, world, causeKey, log = null) {
    if (!npc || npc.specialGuestId !== 'john_darksoul' || causeKey === 'execution') return false;
    const chance = (typeof npc._darksoulReviveChance === 'number') ? npc._darksoulReviveChance : 0.90;
    if (chance <= 0 || Math.random() >= chance) return false;
    const nextChance = Math.max(0, Math.round((chance - 0.10) * 100) / 100);
    npc._darksoulReviveChance = nextChance;
    npc.hp = Math.max(40, Math.round((npc.maxHp || 140) * 0.70));
    npc.hunger = Math.max(npc.hunger || 0, 60);
    npc.warmth = Math.max(npc.warmth || 0, 65);
    npc.poisonedTicks = 0;
    npc.incapacitatedUntil = 0;
    if (world && world.inBounds(npc.x, npc.y) && world.grid[npc.y][npc.x].onFire) {
      const safe = world.findNearestPassableCorpseTile ? world.findNearestPassableCorpseTile(npc.x, npc.y) : null;
      if (safe) { npc.x = safe.x; npc.y = safe.y; npc.rx = safe.x; npc.ry = safe.y; }
    }
    if (npc.say) npc.say(`The embers refuse to fade (${Math.round(nextChance * 100)}%)...`, 'eureka', true);
    const emit = typeof log === 'function' ? log : (world && world.log);
    if (emit) emit(`REFUSE TO HOLLOW! John Darksoul revived at the embers (${Math.round(nextChance * 100)}% resolve remaining)!`, 'drama', { pos: [npc.x, npc.y], npcId: npc.id });
    return true;
  }

  function tryEnterDeathsDoor(npc, world, causeKey, npcs = null, log = null) {
    if (!npc || !world || npc.isSpecialGuest || npc.isUndead) return false;
    if (causeKey === 'execution' || causeKey === 'divine_smite' || causeKey === 'dark_smite' || causeKey === 'oldAge') return false;
    if (npc.deathsDoorUntil > 0 && world.tickCount >= npc.deathsDoorUntil) {
      npc.deathsDoorUntil = 0;
      return false;
    }
    if (npc.deathsDoorUntil > 0) return true;
    const greg = getActiveGuest(world, 'greg_shelter', npcs);
    if (!greg) return false;
    if ((world.day - (npc._deathsDoorSavedDay || -99)) < 5) return false;
    npc.hp = 2;
    npc.poisonedTicks = 0;
    npc.deathsDoorUntil = (world.tickCount || 0) + 220;
    npc._deathsDoorSavedDay = world.day || 1;
    npc.action = "At Death's Door (awaiting diagnosis)!";
    if (npc.say) npc.say("I'm fading... get Dr. Shelter!", 'danger', true);
    const emit = typeof log === 'function' ? log : world.log;
    if (emit) emit(`DEATH'S DOOR! ${npc.name} clung to life—Greg Shelter and his fellows have a brief window to diagnose and save them!`, 'drama', { pos: [npc.x, npc.y], npcId: npc.id });
    return true;
  }

  function findActiveJorgeBathless(world, npcs = null) {
    return getActiveGuest(world, 'jorge_bathless', npcs);
  }

  function assignGregFellows(world, greg, npcs, log = null) {
    if (!world || !greg || !Array.isArray(npcs)) return 0;
    let count = 0;
    for (let i = 0; i < npcs.length; i++) {
      const o = npcs[i];
      if (o && o.alive && o._clinicFellowForId === greg.id && !o.isExiled && !o.isOffMap) count++;
    }
    if (count >= 3) return count;
    for (let i = 0; i < npcs.length && count < 3; i++) {
      const o = npcs[i];
      if (!o || !o.alive || o === greg || o.isSpecialGuest || o.isExiled || o.isOffMap || o.isImprisoned || o.isUndead) continue;
      if (o.getStage && o.getStage() === 'Child') continue;
      if (o._clinicFellowForId === greg.id) continue;
      o._clinicFellowForId = greg.id;
      count++;
      if (o.addJournal) o.addJournal(world, `Assigned as a diagnostic fellow under ${greg.name}`);
    }
    return count;
  }

  function countUndead(npcs) {
    if (!npcs) return 0;
    let c = 0;
    for (let i = 0; i < npcs.length; i++) {
      if (npcs[i] && npcs[i].alive && npcs[i].isUndead) c++;
    }
    return c;
  }

  function tryRaiseDarksignUndead(world, gwyn, npcs, log = null) {
    if (!world || !world.cemetery || !world.cemetery.exists) return null;
    world.cemetery.hasDarksign = true;
    const MAX_UNDEAD = 3;
    if (countUndead(npcs) >= MAX_UNDEAD) return null;
    const roster = npcs || world._npcsRef;
    if (!roster || roster.length >= ((Sim.CONFIG.MAX_POP || 60) + 40)) return null;
    const cx = world.cemetery.cx !== undefined ? world.cemetery.cx : (world.cemetery.x0 + 2);
    const cy = world.cemetery.cy !== undefined ? world.cemetery.cy : (world.cemetery.y0 + 2);
    if (!world.inBounds(cx, cy)) return null;
    if (world.isTileUnlocked && !world.isTileUnlocked(cx, cy)) return null;
    const uName = `Hollow ${((world._nextUndeadNum = (world._nextUndeadNum || 0) + 1))}`;
    const u = new Sim.NPC(roster.length + 1, uName, cx, cy, {
      gen: 1,
      ageDays: 25,
      birthDay: world.day,
      isCommonfolk: true,
      calling: 'Villager',
      traits: ['stoic', 'workaholic'],
      color: '#475569',
      isUndead: true
    });
    u._world = world;
    u._npcs = roster;
    u.hunger = 80;
    u.warmth = 80;
    u.energy = 90;
    u.callingLocked = true;
    u.addJournal(world, 'Raised by Gwyneth Sindere\'s Darksign at the Civic Cemetery');
    roster.push(u);
    const emit = typeof log === 'function' ? log : world.log;
    if (emit) emit(`DARKSIGN! ${u.name} stirred from the Civic Cemetery as an undead laborer!`, 'drama', { pos: [cx, cy], npcId: u.id });
    return u;
  }

  function trySpawnRelicHole(world, laura, log = null) {
    if (!world) return null;
    if (!world.relicHoles) world.relicHoles = [];
    if (world.relicHoles.length >= 3) return null;
    const ub = world.unlockedBounds || { minX: 4, minY: 4, maxX: world.w - 4, maxY: world.h - 4 };
    const minX = Math.max(2, (ub.minX | 0) + 2);
    const minY = Math.max(2, (ub.minY | 0) + 2);
    const maxX = Math.min(world.w - 3, (ub.maxX | 0) - 3);
    const maxY = Math.min(world.h - 3, (ub.maxY | 0) - 3);
    if (maxX <= minX || maxY <= minY) return null;
    const T = Sim.CONFIG.TILES;
    for (let tries = 0; tries < 24; tries++) {
      const rx = minX + Math.floor(Math.random() * (maxX - minX + 1));
      const ry = minY + Math.floor(Math.random() * (maxY - minY + 1));
      if (!world.inBounds(rx, ry)) continue;
      if (world.isTileUnlocked && !world.isTileUnlocked(rx, ry)) continue;
      const t = world.grid[ry][rx];
      if (!t || t.frontierLocked || t.isIndoors || t.onFire) continue;
      if (t.type !== T.GRASS && t.type !== T.DIRT) continue;
      const idx = ry * world.w + rx;
      if (world.roomGrid && world.roomGrid[idx] > 0) continue;
      if (world.lotEstateGrid && world.lotEstateGrid[idx] > 0) continue;
      const hole = { id: (world._nextRelicHoleId = (world._nextRelicHoleId || 0) + 1), x: rx, y: ry, spawnedDay: world.day || 1 };
      world.relicHoles.push(hole);
      const emit = typeof log === 'function' ? log : world.log;
      if (emit) emit(`RELIC HOLE: Laura Loft spotted ancient stonework peeking out at (${rx},${ry})!`, 'life', { pos: [rx, ry], npcId: laura ? laura.id : 0 });
      return hole;
    }
    return null;
  }

  function stepWorld(world, npcs, log = null) {
    if (!world || !npcs) return;
    const activeCount = refreshActiveGuests(world, npcs);
    if (activeCount <= 0) return;
    const now = world.tickCount || 0;
    const T = Sim.CONFIG.TILES;
    const TICKS_PER_DAY = (Sim.CONFIG && Sim.CONFIG.TICKS_PER_DAY) || 840;
    const emit = typeof log === 'function' ? log : world.log;
    const list = world._activeGuests;

    // Periodic tick gate for light aura/world passes (runs every 30 ticks)
    if (now % 30 !== 0) return;

    for (let gi = 0; gi < list.length; gi++) {
      const g = list[gi];
      if (!g || !g.alive) continue;
      const id = g.specialGuestId;

      if (id === 'nicole_bellis') {
        world.unlockedBowlingProp = true;
      } else if (id === 'michelle_yaxson') {
        g._moonwalkAnim = Boolean(world.hour >= 10 && world.hour <= 22);
        if (g._moonwalkAnim) {
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || o === g || !o.alive || o.isOffMap || o.isSleeping) continue;
            if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 6) {
              if (o.adjustFun) o.adjustFun(4);
              if (o.adjustPsyche) o.adjustPsyche(1.2);
            }
          }
        }
      } else if (id === 'gordie_hamsey') {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap || o.calling !== 'Provisioner') continue;
          if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 6) {
            o._gordieBoostUntil = now + 90;
            if (o.adjustPsyche && now % 120 === 0) o.adjustPsyche(-0.8);
          }
        }
      } else if (id === 'shirley_combs' && world.activeCases) {
        for (let ci = 0; ci < world.activeCases.length; ci++) {
          const c = world.activeCases[ci];
          if (!c || c.resolved) continue;
          if ((Math.abs(c.x - g.x) + Math.abs(c.y - g.y)) <= 8) {
            c.progress = Math.min(1.0, (c.progress || 0) + 0.08);
          }
        }
      } else if (id === 'kane_deckerd') {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap || o.isSleeping) continue;
          if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 4) {
            if (o.memory) {
              o.memory.coldFear = Math.min(1, (o.memory.coldFear || 0) + 0.015);
              o.memory.fireFear = Math.min(1, (o.memory.fireFear || 0) + 0.015);
            }
            if (now % 240 === 0 && Math.random() < 0.20) {
              o.isSleeping = true;
              o.moveCooldown = 14;
              if (o.say) o.say('Zzz... listened too long...', 'thought', false);
            }
          }
        }
      } else if (id === 'cub_stoves') {
        if (world.tavern && world.tavernEstateId > 0 && now % 300 === 0) {
          world.tavernLemonade = Math.min(12, (world.tavernLemonade || 0) + 1);
          if (emit && now % 900 === 0) emit(`MEAD HALL SPECIAL: Cub Stoves stocked fresh "lemonade" at the bar. Patrons are squinting suspiciously.`, 'life', { npcId: g.id });
        }
      } else if (id === 'deuce_lane') {
        const isNightV = world.hour >= 20 || world.hour < 6;
        if (isNightV && now >= (g._vigilanteCdUntil || 0)) {
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || o === g || !o.alive || o.isOffMap) continue;
            const isCrim = (o.caughtTheftTimer || 0) > 0 || (o.isExiled && !o.isOffMap) ||
              (o.societyType === 'syndicate' && /Smuggling|Extort|Shakedown/i.test(o.action || ''));
            if (!isCrim) continue;
            if (Math.abs(o.x - g.x) + Math.abs(o.y - g.y) <= 10) {
              o.stunTimer = Math.max(o.stunTimer || 0, 24);
              o.caughtTheftTimer = 0;
              g._vigilanteCdUntil = now + 240;
              if (g.say) g.say('I am the night.', 'danger', true);
              if (world.awardCivicMarks) world.awardCivicMarks(3, 'vigilante', false, [g.x, g.y]);
              if (emit) emit(`VIGILANTE JUSTICE! Deuce Lane subdued ${o.name} in the dark (+3 Marks)!`, 'crime', { pos: [o.x, o.y], npcId: g.id });
              break;
            }
          }
        }
      } else if (id === 'pete_driver') {
        if (!world.webTraps) world.webTraps = [];
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap) continue;
          if ((o.caughtTheftTimer || 0) > 0 && Math.abs(o.x - g.x) + Math.abs(o.y - g.y) <= 6) {
            o.moveCooldown = Math.max(o.moveCooldown || 0, 4);
          }
        }
        if (world.societies && world.webTraps.length < 4 && now % 180 === 0) {
          for (let si = 0; si < world.societies.length; si++) {
            const s = world.societies[si];
            if (!s || !s.active || !world.inBounds(s.hqX, s.hqY)) continue;
            if (world.isTileUnlocked && !world.isTileUnlocked(s.hqX, s.hqY)) continue;
            let exists = false;
            for (let ti = 0; ti < world.webTraps.length; ti++) {
              if (world.webTraps[ti].x === s.hqX && world.webTraps[ti].y === s.hqY) { exists = true; break; }
            }
            if (!exists) world.webTraps.push({ x: s.hqX, y: s.hqY, expireTick: now + 3 * TICKS_PER_DAY });
          }
        }
        // Check trap snares on society members
        for (let ti = world.webTraps.length - 1; ti >= 0; ti--) {
          const wt = world.webTraps[ti];
          if (now >= wt.expireTick) { world.webTraps.splice(ti, 1); continue; }
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || !o.alive || o.societyId <= 0 || o.isSpecialGuest) continue;
            if (Math.abs(o.x - wt.x) + Math.abs(o.y - wt.y) <= 1) {
              o.stunTimer = Math.max(o.stunTimer || 0, 22);
              if (o.say) o.say('Ack! Caught in some odd sticky substance!', 'danger', false);
              world.webTraps.splice(ti, 1);
              break;
            }
          }
        }
      } else if (id === 'thomas_quizzle') {
        if (now >= (g._quizzleSmiteCdUntil || 0) && now % 420 === 0) {
          let foe = null;
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || o === g || !o.alive || o.isOffMap || o.isSpecialGuest) continue;
            if ((g.getTrust ? g.getTrust(o.id) : 0) < -0.40) { foe = o; break; }
          }
          if (foe && world.triggerDivineSmite) {
            g._quizzleSmiteCdUntil = now + (12 + Math.floor(Math.random() * 4)) * TICKS_PER_DAY;
            if (foe.specialGuestId === 'tosark') {
              if (foe.say) foe.say('Not even your whispers touch me!', 'danger', true);
            } else {
              const prevCd = world.smiteCooldownUntil || 0;
              world.smiteCooldownUntil = 0;
              world.triggerDivineSmite(foe, npcs, emit);
              world.smiteCooldownUntil = prevCd;
            }
          }
        }
      } else if (id === 'monsieur_g') {
        if (now % 420 === 0 && (world.lightningProsthetics || 0) < 3) {
          world.lightningProsthetics = (world.lightningProsthetics || 0) + 1;
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (o && o.alive && o.calling === 'Watchman' && o.tool !== 'lightning_prosthetic') {
              o.tool = 'lightning_prosthetic';
              world.lightningProsthetics--;
              if (emit) emit(`INVENTION! Monsieur G fitted Guard ${o.name} with a crackling Lightning Prosthetic!`, 'life', { pos: [o.x, o.y], npcId: o.id });
              break;
            }
          }
        }
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (o && o !== g && o.alive && !o.isOffMap && (Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 5 && o.adjustPsyche) {
            o.adjustPsyche(0.8);
          }
        }
      } else if (id === 'laura_loft') {
        if (now % 420 === 0) trySpawnRelicHole(world, g, emit);
        if (world.relicHoles && world.relicHoles.length > 0) {
          for (let hi = world.relicHoles.length - 1; hi >= 0; hi--) {
            const h = world.relicHoles[hi];
            if (Math.abs(g.x - h.x) + Math.abs(g.y - h.y) <= 2) {
              world.relicHoles.splice(hi, 1);
              g.inventory.stone = (g.inventory.stone || 0) + 2;
              g.inventory.ore = (g.inventory.ore || 0) + 1;
              if (world.awardCivicMarks) world.awardCivicMarks(8, 'relic', false, [h.x, h.y]);
              if (g.say) g.say('Aha! Relic recovered!', 'eureka', true);
              if (emit) emit(`RELIC RECOVERED! Laura Loft excavated an ancient cache at (${h.x},${h.y}) (+2 Stone, +1 Ore, +8 Marks)!`, 'life', { pos: [h.x, h.y], npcId: g.id });
            } else if (!g.isSleeping && g.hunger >= 35 && g.warmth >= 35 && g.moveToward) {
              if (g.moveToward(world, h.x, h.y)) g.action = 'Tracking ancient relic cache';
              break;
            }
          }
        }
      } else if (id === 'jake_firm') {
        const isNight = world.hour >= 21 || world.hour < 5;
        if (g._crateAlertTicks > 0) g._crateAlertTicks = Math.max(0, g._crateAlertTicks - 30);
        g._crateDisguise = Boolean(isNight && g._crateAlertTicks <= 0);
        if (g._crateDisguise) {
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || o === g || !o.alive || o.isOffMap || o.isSleeping) continue;
            if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 3 && o.societyId > 0) {
              g._crateDisguise = false;
              g._crateAlertTicks = 90;
              if (g.say) g.say('!', 'danger', true);
              if (world.exposeSocietyMember) world.exposeSocietyMember(o, g, 'spotted_by_crate', emit);
              break;
            }
          }
        }
      } else if (id === 'sivle_peselry') {
        if (world.isInsideTavern && world.isInsideTavern(g.x, g.y)) {
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (o && o !== g && o.alive && !o.isOffMap && world.isInsideTavern(o.x, o.y)) {
              if (o.adjustFun) o.adjustFun(5);
              if (o.adjustPsyche) o.adjustPsyche(2);
            }
          }
        }
      } else if (id === 'gerald_rivera') {
        if (now % 900 === 0 && world.tossShinyCoin) {
          const prevCd = world.coinTossCooldownUntil || 0;
          world.coinTossCooldownUntil = 0;
          world.tossShinyCoin(g.x, g.y, npcs, emit);
          world.coinTossCooldownUntil = prevCd;
        }
      } else if (id === 'sal_aire' && world.hour >= 6 && world.hour <= 19) {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap) continue;
          if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 5) {
            o.warmth = Math.min(100, (o.warmth || 50) + 1.5);
            if (o.adjustFun) o.adjustFun(2);
          }
        }
      } else if (id === 'robert_rass') {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap) continue;
          if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 6) {
            if (o.anxiousTimer > 0) o.anxiousTimer = Math.max(0, o.anxiousTimer - 12);
            if (o.adjustPsyche) o.adjustPsyche(1.4);
          }
        }
      } else if (id === 'stony_tark') {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap) continue;
          if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 5) {
            o.mentorshipScore = Math.min(2.5, (o.mentorshipScore || 0) + 0.03);
          }
        }
      } else if (id === 'steph_winir' && world.wildlife) {
        for (let wi = 0; wi < world.wildlife.length; wi++) {
          const an = world.wildlife[wi];
          if (!an || !an.active) continue;
          if ((Math.abs(an.x - g.x) + Math.abs(an.y - g.y)) <= 8) {
            an.fleeTicks = 0;
            an.raidTargetX = -1;
            an.raidTargetY = -1;
            an.grazeCd = Math.max(an.grazeCd || 0, 120);
          }
        }
      } else if (id === 'ivy_nox') {
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const nx = g.x + dx, ny = g.y + dy;
            if (!world.inBounds(nx, ny)) continue;
            const nt = world.grid[ny][nx];
            if (nt.type === T.BERRY_BUSH && nt.berries < 3 && now % 90 === 0) nt.berries++;
            else if (nt.type === T.CROP_PLOT && nt.cropStage < 3 && now % 120 === 0) nt.cropStage++;
          }
        }
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap) continue;
          if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 6 && /Chop|Fell/i.test(o.action || '')) {
            g.adjustTrust(o.id, -0.06);
          }
        }
      } else if (id === 'johnathan_goldfoot') {
        if (now % 360 === 0 && world.council && world.council.formed) {
          const reeve = world.council.reeveId > 0 ? npcs[world.council.reeveId - 1] : null;
          if (reeve && reeve.alive) {
            for (let i = 0; i < npcs.length; i++) {
              const o = npcs[i];
              if (o && o !== reeve && o.alive && !o.isOffMap && (Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 6) {
                if (o.adjustTrust) o.adjustTrust(reeve.id, -0.04);
                if (o.adjustFun) o.adjustFun(3);
              }
            }
          }
        }
      } else if (id === 'greg_shelter') {
        assignGregFellows(world, g, npcs, emit);
        // Save any Death's Door patient within reach (Greg or his 3 fellows)
        for (let i = 0; i < npcs.length; i++) {
          const p = npcs[i];
          if (!p || !p.alive || !(p.deathsDoorUntil > 0)) continue;
          if (now >= p.deathsDoorUntil) continue;
          let rescuer = null;
          if ((Math.abs(g.x - p.x) + Math.abs(g.y - p.y)) <= 10) rescuer = g;
          else {
            for (let fi = 0; fi < npcs.length; fi++) {
              const fn = npcs[fi];
              if (fn && fn.alive && fn._clinicFellowForId === g.id &&
                  (Math.abs(fn.x - p.x) + Math.abs(fn.y - p.y)) <= 6) {
                rescuer = fn;
                break;
              }
            }
          }
          if (rescuer) {
            p.deathsDoorUntil = 0;
            p.hp = Math.min(p.maxHp || 100, Math.max(p.hp, 46));
            p.hunger = Math.max(p.hunger, 30);
            p.warmth = Math.max(p.warmth, 30);
            if (p.adjustTrust) p.adjustTrust(rescuer.id, -0.08);
            if (p.adjustFun) p.adjustFun(-4);
            if (rescuer.say) rescuer.say("Not lupus. You'll live.", 'eureka', true);
            if (emit) emit(`DIAGNOSTIC SAVE! ${rescuer.name} pulled ${p.name} back from Death's Door!`, 'life', { pos: [p.x, p.y], npcId: p.id });
          } else if (!g.isSleeping && g.moveToward) {
            if (g.moveToward(world, p.x, p.y)) g.action = "Limping to Death's Door patient!";
          }
        }
        // Periodic non-lethal "diagnostic break-in" by a clinic fellow
        if (now % 900 === 0) {
          let fellow = null;
          let patient = null;
          for (let i = 0; i < npcs.length; i++) {
            const o = npcs[i];
            if (!o || !o.alive || o.isOffMap) continue;
            if (!fellow && o._clinicFellowForId === g.id) fellow = o;
            if (!patient && o.homeRoomId > 0 && !o.isSpecialGuest && o._clinicFellowForId !== g.id) patient = o;
          }
          if (fellow && patient) {
            const pEst = world.getEstateIdForRoom ? world.getEstateIdForRoom(patient.homeRoomId) : 0;
            fellow._diagnosticBreakInEstId = pEst;
            fellow._diagnosticBreakInUntil = now + 180;
            if (patient.say) patient.say('Hey! Who let the doctors in?!', 'warn', true);
            if (patient.adjustTrust) patient.adjustTrust(fellow.id, -0.10);
            if (emit) emit(`DIAGNOSTIC BREAK-IN: Fellow ${fellow.name} rummaged through ${patient.name}'s pantry for clues (non-lethal).`, 'drama', { pos: [patient.x, patient.y], npcId: fellow.id });
          }
        }
      } else if (id === 'bennie_sandy' && now % 300 === 0) {
        if (world.societies) {
          for (let si = 0; si < world.societies.length; si++) {
            const s = world.societies[si];
            if (!s || !s.active) continue;
            for (let mi = 0; mi < s.memberIds.length; mi++) {
              const mn = npcs[s.memberIds[mi] - 1];
              if (!mn || !mn.alive || mn.societyExposed) continue;
              const isCouncil = Boolean(world.council && (world.council.reeveId === mn.id || world.council.wardenId === mn.id || world.council.stewardId === mn.id));
              if (isCouncil && world.exposeSocietyMember) {
                world.exposeSocietyMember(mn, g, 'exposed_by_bennie', emit);
              }
            }
          }
        }
      } else if (id === 'gwyneth_sindere') {
        if (world.cemetery && world.cemetery.exists) {
          world.cemetery.hasDarksign = true;
          if (now % 840 === 0) tryRaiseDarksignUndead(world, g, npcs, emit);
        }
        // Double nearby hearth/campfire fuel duration by restoring half a burn tick periodically
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const nx = g.x + dx, ny = g.y + dy;
            if (!world.inBounds(nx, ny)) continue;
            const nt = world.grid[ny][nx];
            if ((nt.type === T.HEARTH || nt.type === T.CAMPFIRE) && nt.fuel > 0) {
              nt.fuel = Math.min((nt.type.fuel || 200), nt.fuel + 1);
            }
          }
        }
      } else if (id === 'lady_azul') {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap) continue;
          if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 5) {
            if (o.moveCooldown > 1) o.moveCooldown--;
            o.anxiousTimer = Math.max(o.anxiousTimer || 0, 30);
          }
        }
      } else if (id === 'rob_wood' && now % 600 === 0) {
        let poorest = null;
        let lowFood = 99;
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap) continue;
          const food = (o.inventory.berries || 0) + (o.inventory.rations || 0);
          if (food < lowFood) { lowFood = food; poorest = o; }
        }
        if (poorest && lowFood <= 2 && world.estates) {
          poorest.inventory.rations = (poorest.inventory.rations || 0) + 1;
          if (poorest.say) poorest.say('A secret gift of rations!', 'social', false);
        }
      } else if (id === 'tina_trapheart' && world.isInsideTavern && world.isInsideTavern(g.x, g.y)) {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || !o.alive || !world.isInsideTavern(o.x, o.y)) continue;
          if (o.isTavernBrawl && o.combatTargetId > 0) {
            o.combatTargetId = 0;
            o.isTavernBrawl = false;
            o.action = 'Calmed by Tina Trapheart';
          }
          if (o.adjustFun) o.adjustFun(3);
        }
      } else if (id === 'larry_pox') {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap || o.calling !== 'Healer') continue;
          if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 5) {
            o.alchemistLessons = Math.min(5, (o.alchemistLessons || 0) + 0.08);
            if (o.adjustFun && now % 180 === 0) o.adjustFun(-2);
          }
        }
      } else if (id === 'geoff_mahdur' && world.crimeScenes && g.homeRoomId > 0) {
        for (let ci = 0; ci < world.crimeScenes.length; ci++) {
          const cs = world.crimeScenes[ci];
          if (!cs || cs.bodyRemoved || cs.hiddenByGuest || cs.custodyStage === 'buried') continue;
          if ((Math.abs(cs.x - g.x) + Math.abs(cs.y - g.y)) <= 3 && world.inBounds(g.houseX, g.houseY)) {
            cs.x = g.houseX;
            cs.y = g.houseY;
            cs.hiddenByGuest = true;
            cs.hiddenByGuestId = g.id;
            cs.discovered = false;
            cs.custodyStage = 'hidden';
            cs.claimedByGravetenderId = 0;
            if (emit) emit(`EERIE SILENCE: Something dragged remains out of sight near ${g.name}'s cottage.`, 'drama', { pos: [g.x, g.y] });
            break;
          }
        }
      } else if (id === 'jorge_bathless') {
        for (let i = 0; i < npcs.length; i++) {
          const o = npcs[i];
          if (!o || o === g || !o.alive || o.isOffMap) continue;
          if ((Math.abs(o.x - g.x) + Math.abs(o.y - g.y)) <= 6 && o.adjustPsyche) {
            o.adjustPsyche(0.6);
          }
        }
      }
    }
  }

  // Watchman/Sleuth entering a room with a hiddenByGuest corpse uncovers it cleanly
  function tryUncoverHiddenCorpse(world, npc, npcs = null, log = null) {
    if (!world || !npc || !world.crimeScenes) return false;
    if (npc.calling !== 'Watchman' && npc.geniusRole !== 'Sleuth') return false;
    for (let i = 0; i < world.crimeScenes.length; i++) {
      const cs = world.crimeScenes[i];
      if (!cs || !cs.hiddenByGuest || cs.bodyRemoved) continue;
      if ((Math.abs(cs.x - npc.x) + Math.abs(cs.y - npc.y)) <= 4) {
        cs.hiddenByGuest = false;
        cs.discovered = true;
        cs.custodyStage = 'reported';
        if (world.openMurderCase) world.openMurderCase(cs);
        const emit = typeof log === 'function' ? log : world.log;
        if (emit) emit(`GRISLY DISCOVERY! ${npc.name} uncovered ${cs.victimName}'s hidden remains inside a cottage at (${cs.x},${cs.y})!`, 'crime', { pos: [cs.x, cs.y], npcId: npc.id });
        return true;
      }
    }
    return false;
  }

  function getCombatDamageMult(attacker, defender, inTavernBrawl = false) {
    let mult = 1.0;
    if (attacker && attacker.isSpecialGuest) {
      const id = attacker.specialGuestId;
      if (id === 'tosark') mult *= 1.60;
      else if (id === 'stroud_clyfe') {
        const hpRatio = (attacker.hp || 100) / Math.max(1, attacker.maxHp || 100);
        mult *= hpRatio < 0.50 ? 2.10 : (1.0 + (1.0 - hpRatio) * 0.55);
      } else if (id === 'gerald_rivera' && defender && (defender.isExiled || (defender.hasTrait && defender.hasTrait('poacher')))) {
        mult *= 1.75;
      } else if (id === 'nicole_bellis' && defender && (defender.isExiled || (defender.caughtTheftTimer || 0) > 0 || defender.combatTargetId > 0)) {
        mult *= 1.40;
      }
    }
    if (attacker && attacker.hasMasterworkTool) {
      mult *= 1.20;
    }
    if (defender && defender.isSpecialGuest && defender.specialGuestId === 'lark_dent') {
      mult *= 0.45;
    }
    return mult;
  }

  function getBuildSpeedMult(npc) {
    if (npc && npc.specialGuestId === 'bill_bobber') return 2.0;
    return 1.0;
  }

  function getChopSpeedMult(npc) {
    if (npc && npc.specialGuestId === 'raul_bunion') return 2.5;
    return 1.0;
  }

  function getWoodCarryBonus(npc) {
    return (npc && npc.specialGuestId === 'raul_bunion') ? 10 : 0;
  }

  function getColdDrainMult(npc) {
    if (!npc || !npc.isSpecialGuest) return 1.0;
    if (npc.specialGuestId === 'lark_dent') return 0.40;
    if (npc.specialGuestId === 'cub_stoves') return 0.70;
    return 1.0;
  }

  function getHungerDrainMult(npc) {
    return (npc && npc.specialGuestId === 'cub_stoves') ? 0.70 : 1.0;
  }

  function isSpoilImmune(npc) {
    if (!npc || !npc.isSpecialGuest) return false;
    const id = npc.specialGuestId;
    return id === 'cub_stoves' || id === 'perry_celsius' || id === 'gerald_rivera';
  }

  function isCorpseTraumaImmune(npc) {
    return Boolean(npc && npc.specialGuestId === 'geoff_mahdur');
  }

  Sim.SPECIAL_GUESTS = SPECIAL_GUESTS;
  Sim.SPECIAL_GUEST_MAP = SPECIAL_GUEST_MAP;
  Sim.SpecialAbilities = {
    SPECIAL_GUESTS,
    SPECIAL_GUEST_MAP,
    getGuestDef,
    getSignatureAbility,
    isGuestActive,
    isGuestIncapacitated,
    refreshActiveGuests,
    getActiveGuest,
    pickUnseenSpecialGuest,
    canGuestMarry,
    canGuestCourtTarget,
    onGuestSpawned,
    interceptLethalAttack,
    tryJohnDarksoulRevive,
    tryEnterDeathsDoor,
    findActiveJorgeBathless,
    assignGregFellows,
    tryRaiseDarksignUndead,
    trySpawnRelicHole,
    tryUncoverHiddenCorpse,
    stepWorld,
    getCombatDamageMult,
    getBuildSpeedMult,
    getChopSpeedMult,
    getWoodCarryBonus,
    getColdDrainMult,
    getHungerDrainMult,
    isSpoilImmune,
    isCorpseTraumaImmune,
    countUndead
  };
})();
