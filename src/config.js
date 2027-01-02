window.Sim = window.Sim || {};

Sim.CONFIG = {
  VIEW_W: 112,
  VIEW_H: 68,
  GRID_W: 176,
  GRID_H: 116,
  TILE_SIZE: 16,
  INITIAL_NPCS: 26,
  MAIN_CAST_INITIAL: 12,
  COMMONFOLK_INITIAL: 14,
  BOARDING_HALL_CAPACITY: 16,
  BOARDING_HALL_MAX: 3,
  MAX_POP: 56,
  CROSSROADS_MAX_POP: 42,
  TICKS_PER_HOUR: 35, // v1.2.1: 840-tick day (24 * 35) for temporal breathing room
  TICKS_PER_DAY: 840,
  MAX_CARRY: 8,   // Adult/Elder carry limit in bare hands
  CHILD_CARRY: 4, // Child carry limit (0-12d)
  AGE_ADULT: 12,
  CHILD_MAX_AGE: 12,
  AGE_MARRIAGE: 14,
  ELDER_MIN_AGE: 70, // v1.2.1: Extended adulthood; Elder stage at ~70d, natural lifespan 80-100d
  LIFESPAN_MIN: 80,
  LIFESPAN_MAX: 100,
  COUNCIL_MIN_DAY: 6,
  COUNCIL_MIN_ADULTS: 7,
  COUNCIL_TERM_DAYS: 15,
  ROAD_COBBLE_STONE_RESERVE: 18,
  FIRE_SMOLDER_TICKS: 75,
  FIRE_DAMP_TICKS: 240,
  EMBER_IGNITION_COOLDOWN: 660,
  QUENCH_FLASK_RESERVE_CAP: 6,
  TAVERN_STONE_FORTIFY_RESERVE: 24,
  FEUD_COOL_DAYS: 18,
  EXILE_ALERT_COOLDOWN: 140,
  CHARITY_COOLDOWN_TICKS: 240,
  RAID_COOLDOWN_TICKS: 200,
  ROUTINE_CHORE_LOCK_TICKS: 26,
  MAX_RESIDENTIAL_SPRAWL_RADIUS: 75,
  FALLOW_DECAY_TICKS: 2940,
  DAYS_PER_SEASON: 7,
  SEASONS: ['Spring', 'Summer', 'Autumn', 'Winter'],
  MAX_BUSHES: 380,
  MAX_HERB_PATCHES: 34,
  MAX_TREES: 1180,
  MAX_WILDLIFE: 14,
  WILDLIFE_TARGET_WARM: 12,
  WILDLIFE_TARGET_AUTUMN: 10,
  WILDLIFE_TARGET_WINTER: 6,
  MAX_FISH_SHOALS: 18,
  MAP_ARCHETYPES: [
    { id: 'confluence',     name: 'Y-Fork Confluence' },
    { id: 'river_isle',     name: 'The Eye' },
    { id: 'oxbow_ns',       name: 'N-S Oxbow Valley' },
    { id: 'lake_basin',     name: 'Highland Lake Basin' },
    { id: 'crag_pass',      name: 'Crag Ridge & Ponds' },
    { id: 'classic_valley', name: 'Classic River Valley' }
  ],
  COMMONFOLK_PALETTE: ['#6b6357', '#746c5c', '#5e6658', '#6e5c4f', '#5c646d', '#7a6f5d', '#635b52', '#5b6356'],
  COMMONFOLK_MILD_TRAITS: ['stoic', 'caretaker', 'peacemaker', 'fleet_footed', 'gossip', 'glutton', 'ascetic', 'frostborn', 'smokemaster', 'festive'],

  SEASONAL_THEMES: {
    Spring: 'Vernal Bloom',
    Summer: 'Midsummer Fair',
    Autumn: 'Harvest Eve',
    Winter: 'Yule & Wintertide'
  },

  SEASONAL_DECOR_LIST: [
    { id: 'spring_egg_basket',      kindId: 1,  season: 'Spring', name: 'Easter Egg Basket',           lit: false, funAura: 7,  funRadius: 4 },
    { id: 'spring_bunting_post',    kindId: 2,  season: 'Spring', name: 'Spring Ribbon Bunting Post',  lit: false, funAura: 8,  funRadius: 4 },
    { id: 'spring_blossom_planter', kindId: 3,  season: 'Spring', name: 'Vernal Blossom Planter',      lit: false, funAura: 7,  funRadius: 4 },
    { id: 'summer_paper_lantern',   kindId: 4,  season: 'Summer', name: 'Midsummer Paper Lantern',     lit: true,  lightRadius: 3, lightIntensity: 195, lightTone: 'amber',  funAura: 8,  funRadius: 4 },
    { id: 'summer_fair_pennant',    kindId: 5,  season: 'Summer', name: 'Striped Fairground Pennant',  lit: false, funAura: 8,  funRadius: 4 },
    { id: 'autumn_jackolantern',    kindId: 6,  season: 'Autumn', name: "Carved Jack-o'-Lantern",      lit: true,  lightRadius: 3, lightIntensity: 185, lightTone: 'orange', funAura: 9,  funRadius: 4 },
    { id: 'autumn_scarecrow',       kindId: 7,  season: 'Autumn', name: 'Harvest Scarecrow',           lit: false, funAura: 8,  funRadius: 4 },
    { id: 'autumn_skull_lantern',   kindId: 8,  season: 'Autumn', name: 'Flickering Skull Lantern',    lit: true,  lightRadius: 3, lightIntensity: 175, lightTone: 'orange', funAura: 7,  funRadius: 4 },
    { id: 'winter_door_wreath',     kindId: 9,  season: 'Winter', name: 'Evergreen Pine & Berry Wreath', lit: false, funAura: 8, funRadius: 4 },
    { id: 'winter_garland_post',    kindId: 10, season: 'Winter', name: 'Festive Lit Garland Post',    lit: true,  lightRadius: 3, lightIntensity: 205, lightTone: 'warm',   funAura: 9,  funRadius: 4 },
    { id: 'winter_yule_tree',       kindId: 11, season: 'Winter', name: 'Trimmed Yule Tree',           lit: true,  lightRadius: 4, lightIntensity: 225, lightTone: 'warm',   funAura: 16, funRadius: 5, maxCount: 1 }
  ],

  TOOLS: {
    none:       { id: 'none',       name: 'Bare Hands', rank: 0, dmg: 6,  chopCd: 4, quarryCd: 7, woundType: 'blunt' },
    wood_club:   { id: 'wood_club',   name: 'Wood Club',   rank: 1, dmg: 11, chopCd: 4, quarryCd: 7, woundType: 'blunt' },
    fishing_rod: { id: 'fishing_rod', name: 'Fishing Rod', rank: 1, dmg: 8,  chopCd: 4, quarryCd: 7, isFishingRod: true, woundType: 'blunt' },
    stone_axe:   { id: 'stone_axe',   name: 'Stone Axe',   rank: 2, dmg: 18, chopCd: 2, quarryCd: 4, woundType: 'slash' },
    iron_axe:   { id: 'iron_axe',   name: 'Iron Axe',   rank: 3, dmg: 22, chopCd: 1, quarryCd: 2, canHarvestTier2: true, woundType: 'iron_cleave' },
    iron_blade: { id: 'iron_blade', name: 'Iron Blade', rank: 4, dmg: 29, chopCd: 3, quarryCd: 6, woundType: 'iron_blade' },
    lightning_prosthetic: { id: 'lightning_prosthetic', name: 'Lightning Prosthetic', rank: 4, dmg: 26, chopCd: 3, quarryCd: 5, stunsCriminals: true, isGuestInvention: true, woundType: 'blunt' }
  },

  ARMOR: {
    none:           { id: 'none',           name: 'None',           rank: 0, dmgMult: 1.0,  coldMult: 1.0 },
    leather_jerkin: { id: 'leather_jerkin', name: 'Leather Jerkin', rank: 1, dmgMult: 0.78, coldMult: 0.84 },
    iron_mail:      { id: 'iron_mail',      name: 'Iron Mail',      rank: 2, dmgMult: 0.58, coldMult: 0.90 }
  },

  TILES: {
    DIRT:          { id: 0,  name: 'Dirt',           color: '#33281e', ignition: Infinity, fuel: 0,   cooling: 0.09,  maxIntegrity: 0,   walkable: true },
    GRASS:         { id: 1,  name: 'Grass',          color: '#1e2d22', ignition: 185,      fuel: 30,  cooling: 0.08,  maxIntegrity: 0,   walkable: true },
    WATER:         { id: 2,  name: 'Water',          color: '#10253b', ignition: Infinity, fuel: 0,   cooling: 0.25,  maxIntegrity: 0,   walkable: false },
    TREE:          { id: 3,  name: 'Tree',           color: '#142419', ignition: 235,      fuel: 130, cooling: 0.06,  maxIntegrity: 100, walkable: true,  isResourceNode: true, resourceTier: 1, resourceYield: 'Wood (Timber)', harvestReq: 'Any Tool / Hand-Chop', resourceStateKind: 'felled' },
    BERRY_BUSH:    { id: 4,  name: 'Berry Bush',     color: '#243b1c', ignition: 195,      fuel: 45,  cooling: 0.07,  maxIntegrity: 0,   walkable: true,  isResourceNode: true, resourceTier: 1, resourceYield: 'Wild Berries', harvestReq: 'Hand-Foraged', resourceStateKind: 'berries', maxCharges: 3 },
    STONE_NODE:    { id: 5,  name: 'Boulder',        color: '#4b5563', ignition: Infinity, fuel: 0,   cooling: 0.10,  maxIntegrity: 0,   walkable: true,  isResourceNode: true, isHardObstacle: true, resourceTier: 1, resourceYield: 'Cut Stone', harvestReq: 'Any Tool / Quarry', resourceStateKind: 'quarry' },
    WOOD_WALL:     { id: 6,  name: 'Wood Wall',      color: '#5c3a1e', ignition: 185,      fuel: 175, cooling: 0.045, maxIntegrity: 100, walkable: false, isWall: true, isSolidWall: true, wallTier: 1 },
    STONE_WALL:    { id: 7,  name: 'Stone Wall',     color: '#64707d', ignition: Infinity, fuel: 0,   cooling: 0.05,  maxIntegrity: 300, walkable: false, isWall: true, isSolidWall: true, isMasonryWall: true, wallTier: 1 },
    CAMPFIRE:      { id: 8,  name: 'Campfire',       color: '#d95b16', ignition: Infinity, fuel: 170, cooling: 0.02,  maxIntegrity: 0,   walkable: true },
    ASH:           { id: 9,  name: 'Ash',            color: '#1c1c1f', ignition: Infinity, fuel: 0,   cooling: 0.09,  maxIntegrity: 0,   walkable: true },
    WOOD_BRIDGE:   { id: 10, name: 'Wood Bridge',    color: '#6e4419', ignition: 230,      fuel: 110, cooling: 0.14,  maxIntegrity: 115, walkable: true },
    STONE_BRIDGE:  { id: 11, name: 'Stone Bridge',   color: '#7c8794', ignition: Infinity, fuel: 0,   cooling: 0.16,  maxIntegrity: 400, walkable: true },
    WOOD_CRATE:    { id: 12, name: 'Wood Crate',     color: '#784418', ignition: 180,      fuel: 140, cooling: 0.06,  maxIntegrity: 95,  walkable: true,  isStorage: true, isStorageTile: true, propKind: 'storage', cap: 30 },
    DRYING_RACK:   { id: 13, name: 'Drying Rack',    color: '#853a16', ignition: 195,      fuel: 95,  cooling: 0.07,  maxIntegrity: 90,  walkable: true,  isStorage: true, isStorageTile: true, propKind: 'storage', cap: 16 },
    STONE_GRANARY: { id: 14, name: 'Stone Granary',  color: '#8b97a6', ignition: Infinity, fuel: 0,   cooling: 0.11,  maxIntegrity: 350, walkable: true,  isStorage: true, isStorageTile: true, propKind: 'storage', cap: 60 },
    WOOD_DOOR:     { id: 15, name: 'Wood Door',      color: '#8f5e1e', ignition: 195,      fuel: 120, cooling: 0.04,  maxIntegrity: 110, walkable: true,  isDoor: true, isHouseDoor: true, doorTier: 1 },
    HEARTH:        { id: 16, name: 'Stone Hearth',   color: '#c2591b', ignition: Infinity, fuel: 240, cooling: 0.018, maxIntegrity: 250, walkable: false, isHearth: true },
    MEMORIAL:      { id: 17, name: 'Memorial Cairn', color: '#64748b', ignition: Infinity, fuel: 0,   cooling: 0.09,  maxIntegrity: 500, walkable: true,  isMemorial: true, propKind: 'memorial' },
    BED:           { id: 18, name: 'Straw Bed',      color: '#b45309', ignition: 180,      fuel: 85,  cooling: 0.038, maxIntegrity: 105, walkable: true,  isBed: true },
    WOOD_FLOOR:    { id: 19, name: 'Timber Floor',   color: '#473628', ignition: 215,      fuel: 70,  cooling: 0.042, maxIntegrity: 150, walkable: true,  isFloor: true },
    STONE_FLOOR:   { id: 20, name: 'Manor Flagstone',color: '#4b5563', ignition: Infinity, fuel: 0,   cooling: 0.035, maxIntegrity: 320, walkable: true,  isFloor: true, isStoneFloor: true },
    TORCH_POST:    { id: 21, name: 'Torch Post',     color: '#d97706', ignition: 195,      fuel: 70,  cooling: 0.08,  maxIntegrity: 95,  walkable: false, isLamp: true, lightRadius: 3 },
    STONE_BRAZIER: { id: 22, name: 'Stone Brazier',  color: '#f59e0b', ignition: Infinity, fuel: 0,   cooling: 0.07,  maxIntegrity: 280, walkable: false, isLamp: true, isWeatherproofLamp: true, lightRadius: 4 },
    COBBLE_ROAD:   { id: 23, name: 'Cobble Road',    color: '#525b66', ignition: Infinity, fuel: 0,   cooling: 0.14,  maxIntegrity: 450, walkable: true,  isRoad: true },
    IRON_BAR_WALL: { id: 24, name: 'Iron-Barred Wall', color: '#475569', ignition: Infinity, fuel: 0, cooling: 0.055, maxIntegrity: 380, walkable: false, isWall: true, isSolidWall: false, isMasonryWall: true, isGaolWall: true, wallTier: 2 },
    CELL_DOOR:     { id: 25, name: 'Locked Cell Door', color: '#334155', ignition: Infinity, fuel: 0, cooling: 0.045, maxIntegrity: 340, walkable: true,  isDoor: true, isHouseDoor: false, isCellDoor: true, doorTier: 2 },
    CROP_PLOT:     { id: 26, name: 'Cultivated Crop Plot', color: '#4a3723', ignition: 205,      fuel: 55, cooling: 0.08, maxIntegrity: 110, walkable: true,  isCropPlot: true, propKind: 'crop_plot' },
    LIVESTOCK_PADDOCK: { id: 27, name: 'Livestock Paddock', color: '#2b3d26', ignition: 210,  fuel: 50, cooling: 0.08, maxIntegrity: 120, walkable: true,  isPaddock: true, propKind: 'paddock' },
    SEED_LEDGER:   { id: 28, name: 'Seed Ledger Desk', color: '#6d4c2f', ignition: 175,      fuel: 90, cooling: 0.04, maxIntegrity: 135, walkable: true,  isSeedLedger: true, isSpecialistProp: true, propKind: 'seed_ledger' },
    CASE_LEDGER:   { id: 29, name: 'Case Ledger Desk', color: '#4c3b6d', ignition: 175,      fuel: 90, cooling: 0.04, maxIntegrity: 135, walkable: true,  isCaseLedger: true, isSpecialistProp: true, propKind: 'case_ledger' },
    BREWING_VAT:   { id: 30, name: 'Brewing Vat',      color: '#92400e', ignition: 190,      fuel: 110, cooling: 0.04, maxIntegrity: 180, walkable: true, isBrewingVat: true, propKind: 'brewing_vat' },
    TAVERN_TABLE:  { id: 31, name: 'Mead Hall Table',  color: '#78350f', ignition: 185,      fuel: 90, cooling: 0.04, maxIntegrity: 140, walkable: true, isTavernTable: true, propKind: 'tavern_table' },
    BAR_COUNTER:   { id: 32, name: 'Mead Hall Bar',    color: '#6b3410', ignition: 185,      fuel: 100, cooling: 0.04, maxIntegrity: 150, walkable: true, isBarCounter: true, propKind: 'tavern_table' },
    MORGUE_SLAB:   { id: 33, name: 'Autopsy Morgue Slab', color: '#64748b', ignition: Infinity, fuel: 0, cooling: 0.05, maxIntegrity: 280, walkable: true, isMorgueSlab: true, isSpecialistProp: true, propKind: 'morgue_slab' },
    IRON_ORE:      { id: 34, name: 'Iron Ore Vein',       color: '#7c4a32', ignition: Infinity, fuel: 0,   cooling: 0.10,  maxIntegrity: 0,   walkable: true,  isOreNode: true, isResourceNode: true, isHardObstacle: true, resourceTier: 2, resourceYield: 'Raw Iron Ore', harvestReq: 'Stone Axe+ Required', resourceStateKind: 'quarry' },
    IRONWOOD_TREE: { id: 35, name: 'Ironwood Tree',       color: '#2b1f1a', ignition: 320,      fuel: 150, cooling: 0.06,  maxIntegrity: 160, walkable: true,  isIronwood: true, isResourceNode: true, isHardObstacle: true, resourceTier: 2, resourceYield: 'Hardwood Timber', harvestReq: 'Iron Axe Required', resourceStateKind: 'felled' },
    GRANITE_NODE:  { id: 36, name: 'Granite Outcrop',     color: '#64748b', ignition: Infinity, fuel: 0,   cooling: 0.10,  maxIntegrity: 0,   walkable: true,  isGraniteNode: true, isResourceNode: true, isHardObstacle: true, resourceTier: 2, resourceYield: 'Dressed Ashlar Granite', harvestReq: 'Iron Axe Required', resourceStateKind: 'quarry' },
    FORGE_LEDGER:  { id: 37, name: 'Forge Blueprint Desk', color: '#7c2d12', ignition: 195,     fuel: 90,  cooling: 0.04,  maxIntegrity: 160, walkable: true,  isForgeLedger: true, isSpecialistProp: true, propKind: 'forge' },
    BLOOMERY:      { id: 38, name: 'Stone Bloomery',      color: '#b45309', ignition: Infinity, fuel: 260, cooling: 0.018, maxIntegrity: 320, walkable: false, isBloomery: true, isSpecialistProp: true, propKind: 'forge' },
    ANVIL:         { id: 39, name: 'Forging Anvil',       color: '#475569', ignition: Infinity, fuel: 0,   cooling: 0.06,  maxIntegrity: 380, walkable: true,  isAnvil: true, isSpecialistProp: true, propKind: 'forge' },
    ARMORY_RACK:   { id: 40, name: 'Armory Rack',         color: '#6b4226', ignition: 220,      fuel: 100, cooling: 0.05,  maxIntegrity: 220, walkable: true,  isArmoryRack: true, isSpecialistProp: true, propKind: 'forge' },
    HARDWOOD_WALL: { id: 41, name: 'Hardwood Wall',       color: '#4a2b18', ignition: 310,      fuel: 140, cooling: 0.04,  maxIntegrity: 220, walkable: false, isWall: true, isSolidWall: true, isTier2Wall: true, isHardwoodWall: true, wallTier: 2 },
    ASHLAR_WALL:   { id: 42, name: 'Ashlar Masonry Wall', color: '#8b95a5', ignition: Infinity, fuel: 0,   cooling: 0.032, maxIntegrity: 500, walkable: false, isWall: true, isSolidWall: true, isMasonryWall: true, isTier2Wall: true, isAshlarWall: true, wallTier: 2 },
    IRON_DOOR:     { id: 43, name: 'Iron-Bound Door',     color: '#475569', ignition: Infinity, fuel: 0,   cooling: 0.038, maxIntegrity: 380, walkable: true,  isDoor: true, isHouseDoor: true, isIronDoor: true, doorTier: 2 },
    HERB_PATCH:       { id: 44, name: 'Wild Herb Patch',        color: '#1f4d36', ignition: 195,      fuel: 35,  cooling: 0.08,  maxIntegrity: 0,   walkable: true,  isHerbPatch: true, isResourceNode: true, resourceTier: 1, resourceYield: 'Medicinal Herbs', harvestReq: 'Hand-Foraged', resourceStateKind: 'charges', maxCharges: 3 },
    ALEMBIC:          { id: 45, name: 'Distilling Alembic',     color: '#0d9488', ignition: Infinity, fuel: 0,   cooling: 0.05,  maxIntegrity: 220, walkable: true,  isAlembic: true, isSpecialistProp: true, propKind: 'alchemy' },
    APOTHECARY_SHELF: { id: 46, name: 'Apothecary Shelf',       color: '#115e59', ignition: 185,      fuel: 85,  cooling: 0.05,  maxIntegrity: 150, walkable: true,  isApothecaryShelf: true, isSpecialistProp: true, propKind: 'alchemy', cap: 24 },
    ALCHEMY_LEDGER:   { id: 47, name: 'Alchemy Formulary Desk', color: '#134e4a', ignition: 175,      fuel: 90,  cooling: 0.04,  maxIntegrity: 140, walkable: true,  isAlchemyLedger: true, isSpecialistProp: true, propKind: 'alchemy' },
    LOFT_STAIRS:      { id: 48, name: 'Boarding Loft Stairs',   color: '#78350f', ignition: 195,      fuel: 100, cooling: 0.045, maxIntegrity: 160, walkable: true,  isLoftStairs: true, isSpecialistProp: true, propKind: 'boarding_hall' },
    DEAD_DROP:        { id: 49, name: 'Syndicate Dead Drop',    color: '#b45309', ignition: 225,      fuel: 80,  cooling: 0.05,  maxIntegrity: 140, walkable: true,  isDeadDrop: true, isSpecialistProp: true, propKind: 'dead_drop' },
    OCCULT_SHRINE:    { id: 50, name: 'Twilight Cult Shrine',   color: '#581c87', ignition: Infinity, fuel: 0,   cooling: 0.06,  maxIntegrity: 260, walkable: true,  isOccultShrine: true, isSpecialistProp: true, propKind: 'occult_shrine' },
    COUNCIL_DAIS:     { id: 51, name: 'Council Dais',           color: '#854d0e', ignition: Infinity, fuel: 0,   cooling: 0.05,  maxIntegrity: 320, walkable: true,  isCouncilDais: true, isSpecialistProp: true, propKind: 'moot_hall' },
    BALLOT_URN:       { id: 52, name: 'Ballot Urn',             color: '#92400e', ignition: Infinity, fuel: 0,   cooling: 0.05,  maxIntegrity: 300, walkable: true,  isBallotUrn: true, isSpecialistProp: true, propKind: 'moot_hall' },
    MOOT_BENCH:       { id: 53, name: 'Town Hall Pew',          color: '#713f12', ignition: Infinity, fuel: 0,   cooling: 0.045, maxIntegrity: 260, walkable: true,  isMootBench: true, isSpecialistProp: true, propKind: 'moot_hall' },
    HALL_CARPET:      { id: 54, name: 'Town Hall Runner',       color: '#7f1d1d', ignition: Infinity, fuel: 0,   cooling: 0.045, maxIntegrity: 260, walkable: true,  isFloor: true, isHallCarpet: true },
    FISHING_DOCK:     { id: 55, name: 'Timber Fishing Pier',    color: '#784824', ignition: 230,      fuel: 95,  cooling: 0.14,  maxIntegrity: 160, walkable: true,  isFishingDock: true, isSpecialistProp: true, propKind: 'fishing_dock' },
    FISH_TRAP:        { id: 56, name: 'Wicker Fish Trap',       color: '#8f6b32', ignition: 220,      fuel: 65,  cooling: 0.16,  maxIntegrity: 120, walkable: false, isFishTrap: true, isSpecialistProp: true, propKind: 'fish_trap' },
    CLIFF:            { id: 57, name: 'Granite Crag Cliff',     color: '#475569', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 0,   walkable: false, isCliff: true, isHardObstacle: true, isResourceNode: false },
    FLOWER_TROUGH:    { id: 58, name: 'Flower Trough',          color: '#be185d', ignition: 205,      fuel: 40,  cooling: 0.08,  maxIntegrity: 120, walkable: true,  isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 10, funRadius: 5, placeKey: 'flower_trough', cost: 15 },
    CARVED_LANTERN:   { id: 59, name: 'Carved Lantern Post',    color: '#f59e0b', ignition: Infinity, fuel: 0,   cooling: 0.07,  maxIntegrity: 220, walkable: false, isLamp: true, isWeatherproofLamp: true, lightRadius: 4, isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 9, funRadius: 5, placeKey: 'carved_lantern', cost: 15 },
    FOUNDERS_STATUE:  { id: 60, name: 'Founders Statue',        color: '#94a3b8', ignition: Infinity, fuel: 0,   cooling: 0.07,  maxIntegrity: 500, walkable: false, isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 18, funRadius: 5, placeKey: 'founders_statue', cost: 30 },
    DICE_TABLE:       { id: 61, name: 'Dice & Board Table',     color: '#92400e', ignition: 195,      fuel: 80,  cooling: 0.05,  maxIntegrity: 160, walkable: true,  isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 8, funRadius: 4, placeKey: 'dice_table', cost: 35 },
    BARD_STAGE:       { id: 62, name: 'Bard Stage',             color: '#7c2d12', ignition: 205,      fuel: 90,  cooling: 0.05,  maxIntegrity: 190, walkable: true,  isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 12, funRadius: 5, placeKey: 'bard_stage', cost: 45 },
    ARCHERY_BUTT:     { id: 63, name: 'Archery Butt',           color: '#a16207', ignition: 200,      fuel: 70,  cooling: 0.06,  maxIntegrity: 160, walkable: false, isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 6, funRadius: 4, placeKey: 'archery_butt', cost: 40 },
    PILLORY:          { id: 64, name: 'Stocks',                 color: '#78350f', ignition: 215,      fuel: 95,  cooling: 0.05,  maxIntegrity: 240, walkable: true,  isPillory: true, isFunProp: true, isPlayerPlaceable: true, propKind: 'pillory', funAura: 4, funRadius: 4, placeKey: 'pillory', cost: 60 },
    ARENA_POST:       { id: 65, name: 'Dueling Arena Post',     color: '#78350f', ignition: Infinity, fuel: 0,   cooling: 0.07,  maxIntegrity: 400, walkable: false, isArenaPerimeter: true, isPlayerPlaceable: true, propKind: 'arena', placeKey: 'arena', cost: 100 },
    ARENA_SAND:       { id: 66, name: 'Dueling Arena Sand',     color: '#b49463', ignition: Infinity, fuel: 0,   cooling: 0.10,  maxIntegrity: 400, walkable: true,  isArenaFloor: true, isPlayerPlaceable: true, propKind: 'arena', funAura: 8, funRadius: 5, placeKey: 'arena', cost: 100 },
    DECOR_LANTERN:        { id: 67, name: 'Iron Street Lantern',    color: '#f59e0b', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: true,  isAnimatedDecor: true, decorLight: 'lantern', isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_lantern', cost: 0 },
    DECOR_BRAZIER:        { id: 68, name: 'Stone Brazier',          color: '#ea580c', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: false, isAnimatedDecor: true, decorLight: 'brazier', isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_brazier', cost: 0 },
    DECOR_BANNER_POST:    { id: 69, name: 'Clan Banner Post',       color: '#d97706', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: true,  isAnimatedDecor: true, isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_banner_post', cost: 0 },
    DECOR_FLOWER_BED:     { id: 70, name: 'Flower Bed',             color: '#ec4899', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: true,  isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_flower_bed', cost: 0 },
    DECOR_HEDGE:          { id: 71, name: 'Trimmed Hedge',          color: '#15803d', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: true,  isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_hedge', cost: 0 },
    DECOR_FOUNTAIN:       { id: 72, name: 'Stone Fountain',         color: '#38bdf8', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: false, isAnimatedDecor: true, isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_fountain', cost: 0 },
    DECOR_BENCH:          { id: 73, name: 'Wooden Bench',           color: '#92400e', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: true,  isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_bench', cost: 0 },
    DECOR_FENCE:          { id: 74, name: 'Timber Fence',           color: '#78350f', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: false, blocksMovement: true, isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_fence', cost: 0 },
    DECOR_SIGNPOST:       { id: 75, name: 'Wooden Signpost',        color: '#a16207', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: true,  isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_signpost', cost: 0 },
    DECOR_BARREL_CLUSTER: { id: 76, name: 'Barrel & Crate Cluster', color: '#b45309', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: true,  isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'decor_barrel_cluster', cost: 0 },
    // v2.9.0: Tier 2 Industrial Quarter core tiles (built from Hardwood + Granite)
    SMOKEHOUSE:           { id: 77, name: 'Smokehouse',             color: '#7c2d12', ignition: Infinity, fuel: 220, cooling: 0.02,  maxIntegrity: 420, walkable: true,  isStorage: true, isStorageTile: true, isIndustrialCore: true, industrialKind: 'smokehouse', propKind: 'storage', cap: 96 },
    STOREHOUSE:           { id: 78, name: 'Storehouse',             color: '#57534e', ignition: Infinity, fuel: 0,   cooling: 0.12,  maxIntegrity: 480, walkable: true,  isStorage: true, isStorageTile: true, isIndustrialCore: true, industrialKind: 'storehouse', propKind: 'storage', cap: 220 },
    GRANITE_FOUNDRY:      { id: 79, name: 'Granite Foundry',        color: '#9a3412', ignition: Infinity, fuel: 320, cooling: 0.015, maxIntegrity: 520, walkable: false, isBloomery: true, isSpecialistProp: true, isIndustrialCore: true, industrialKind: 'foundry', propKind: 'forge' },
    MASONS_YARD:          { id: 80, name: "Mason's Yard",           color: '#64748b', ignition: Infinity, fuel: 0,   cooling: 0.09,  maxIntegrity: 440, walkable: true,  isSpecialistProp: true, isIndustrialCore: true, industrialKind: 'masons_yard', propKind: 'masons_yard' },
    GRAIN_SILO:           { id: 81, name: 'Grain Silo',             color: '#a16207', ignition: Infinity, fuel: 0,   cooling: 0.14,  maxIntegrity: 440, walkable: true,  isStorage: true, isStorageTile: true, isIndustrialCore: true, industrialKind: 'grain_silo', propKind: 'storage', cap: 240 },
    // v3.3.0: Civic Plaza Structures (villager-built) & Expanded Entertainment Props
    TOWN_WELL:            { id: 82, name: 'Stone Town Well',        color: '#64748b', ignition: Infinity, fuel: 0,   cooling: 0.14,  maxIntegrity: 480, walkable: false, isTownWell: true, isCivicPlazaProp: true, isWaterSource: true, propKind: 'town_well' },
    MARKET_STALL:         { id: 83, name: 'Market Stall',           color: '#b45309', ignition: 205,      fuel: 85,  cooling: 0.06,  maxIntegrity: 220, walkable: false, isMarketStall: true, isCivicPlazaProp: true, propKind: 'market_stall' },
    NOTICE_BOARD:         { id: 84, name: 'Town Notice Board',      color: '#78350f', ignition: 195,      fuel: 70,  cooling: 0.06,  maxIntegrity: 220, walkable: false, isNoticeBoard: true, isCivicPlazaProp: true, propKind: 'notice_board' },
    HNEFATAFL_TABLE:      { id: 85, name: 'Hnefatafl Board',        color: '#7c5329', ignition: 195,      fuel: 80,  cooling: 0.05,  maxIntegrity: 160, walkable: true,  isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 9,  funRadius: 4, placeKey: 'hnefatafl_table', cost: 35 },
    STORY_FIREPIT:        { id: 86, name: "Storyteller's Firepit",  color: '#ea580c', ignition: Infinity, fuel: 0,   cooling: 0.04,  maxIntegrity: 260, walkable: false, isLamp: true, isWeatherproofLamp: true, lightRadius: 4, isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 11, funRadius: 5, placeKey: 'story_firepit', cost: 40 },
    SPARRING_DUMMY:       { id: 87, name: 'Sparring Dummy',         color: '#a16207', ignition: 205,      fuel: 70,  cooling: 0.06,  maxIntegrity: 180, walkable: false, isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 6,  funRadius: 4, placeKey: 'sparring_dummy', cost: 20 },
    QUOITS_PIT:           { id: 88, name: 'Quoits Pit',             color: '#9a7b4f', ignition: Infinity, fuel: 0,   cooling: 0.09,  maxIntegrity: 200, walkable: true,  isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 8,  funRadius: 4, placeKey: 'quoits_pit', cost: 25 },
    MAYPOLE:              { id: 89, name: 'Maypole',                color: '#ec4899', ignition: 210,      fuel: 80,  cooling: 0.07,  maxIntegrity: 220, walkable: false, isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 14, funRadius: 6, placeKey: 'maypole', cost: 45 },
    // v3.3.1: Wildlife-proof hinged Timber Gate (villagers pass freely, wildlife blocked)
    WOOD_GATE:            { id: 90, name: 'Timber Gate',            color: '#92400e', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 200, walkable: true,  blocksMovement: false, isWoodGate: true, isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'wood_gate', cost: 0 },
    // v3.3.2: Player-placed permanent footpath / packed road (connects to cobble, dirt paths, bridges & gates)
    PACKED_ROAD:          { id: 91, name: 'Packed Road',            color: '#8f7758', ignition: Infinity, fuel: 0,   cooling: 0.12,  maxIntegrity: 420, walkable: true,  blocksMovement: false, isRoad: true, isPlayerRoad: true, isPlayerPlaceable: true, isDecorProp: true, propKind: 'decor_prop', funAura: 0, funRadius: 0, placeKey: 'player_road', cost: 0 },
    // v3.4.0: Compact Municipal Offices (staked inside Municipal zone once each sector lead is active)
    WORKS_OFFICE:         { id: 92, name: 'Works Office',           color: '#64748b', ignition: Infinity, fuel: 0,   cooling: 0.12,  maxIntegrity: 420, walkable: true,  isMunicipalOffice: true, officeKind: 'works_office', isIndustrialCore: true, industrialKind: 'works_office', propKind: 'municipal_office' },
    TALLY_HOUSE:          { id: 93, name: 'Tally House',            color: '#b45309', ignition: Infinity, fuel: 0,   cooling: 0.12,  maxIntegrity: 420, walkable: true,  isMunicipalOffice: true, officeKind: 'tally_house',  isIndustrialCore: true, industrialKind: 'tally_house',  propKind: 'municipal_office' },
    WATCHHOUSE:           { id: 94, name: 'Watchhouse',             color: '#3b82f6', ignition: Infinity, fuel: 0,   cooling: 0.12,  maxIntegrity: 440, walkable: true,  isMunicipalOffice: true, officeKind: 'watchhouse',   isIndustrialCore: true, industrialKind: 'watchhouse',   propKind: 'municipal_office' },
    // v3.5.0: Guest-unlocked Bowling Lane
    BOWLING_LANE:         { id: 95, name: 'Bowling Lane',           color: '#8b5a2b', ignition: 205,      fuel: 75,  cooling: 0.07,  maxIntegrity: 210, walkable: true,  isFunProp: true, isPlayerPlaceable: true, propKind: 'fun_prop', funAura: 10, funRadius: 4, placeKey: 'bowling_lane', cost: 30 },
    // v3.5.2: Grand Guildhall corner office desk (one per sector: industry, food, culture, security)
    GUILD_DESK:           { id: 96, name: 'Guildhall Desk',         color: '#854d0e', ignition: Infinity, fuel: 0,   cooling: 0.08,  maxIntegrity: 360, walkable: true,  isGuildDesk: true, isCivicInterior: true, propKind: 'guild_desk' }
  },

  INDUSTRIAL_WORKSHOPS: {
    smithy:      { kind: 'smithy',      name: "Blacksmith's Smithy", tileKey: 'BLOOMERY',        w: 4, h: 3, stoneCost: 4, woodCost: 2, hardwoodCost: 0, ashlarCost: 0, tier: 1, maxCount: 1, desc: 'Basic stone-walled forge workshop built in the Craft Zone when a Blacksmith arises.' },
    grain_silo:  { kind: 'grain_silo',  name: 'Grain Silo',          tileKey: 'GRAIN_SILO',      w: 3, h: 3, woodCost: 5, stoneCost: 5, hardwoodCost: 0, ashlarCost: 0, tier: 1, maxCount: 4, craftOnly: true, fillThreshold: 0.80, desc: 'Craft-zone bulk Grain Silo (240 cap, 0.12x spoilage). Subsequent silos build only once existing silos reach 80% full.' },
    smokehouse:  { kind: 'smokehouse',  name: 'Smokehouse',          tileKey: 'SMOKEHOUSE',      w: 3, h: 3, hardwoodCost: 4, ashlarCost: 4, maxCount: 2, fillThreshold: 0.80, desc: 'Roofed stone-and-hardwood smokehouse (3x curing speed, 96 cap, retires drying rack spam).' },
    storehouse:  { kind: 'storehouse',  name: 'Storehouse',          tileKey: 'STOREHOUSE',      w: 3, h: 3, hardwoodCost: 5, ashlarCost: 5, maxCount: 2, fillThreshold: 0.80, desc: 'Granite-and-timber warehouse (220 cap, 0.18x spoilage, suppresses small granaries).' },
    foundry:     { kind: 'foundry',     name: 'Granite Foundry', tileKey: 'GRANITE_FOUNDRY', w: 3, h: 3, hardwoodCost: 4, ashlarCost: 5, maxCount: 1, desc: 'Upgraded walled granite furnace & timber awning forge.' },
    masons_yard:  { kind: 'masons_yard',  name: "Mason's Yard",    tileKey: 'MASONS_YARD',     w: 3, h: 3, hardwoodCost: 4, ashlarCost: 4, maxCount: 1, desc: 'Timber-and-granite production yard (-25% build cooldown, -1 mat discount on workshops).' },
    works_office: { kind: 'works_office', name: 'Works Office',    tileKey: 'WORKS_OFFICE',    w: 3, h: 3, woodCost: 4, stoneCost: 5, hardwoodCost: 0, ashlarCost: 0, tier: 1, maxCount: 1, zoneRole: 'municipal', municipalOffice: true, retired: true, sector: 'industry', desc: "Legacy Foreman's Municipal office (superseded by Grand Guildhall)." },
    tally_house:  { kind: 'tally_house',  name: 'Tally House',     tileKey: 'TALLY_HOUSE',     w: 3, h: 3, woodCost: 4, stoneCost: 5, hardwoodCost: 0, ashlarCost: 0, tier: 1, maxCount: 1, zoneRole: 'municipal', municipalOffice: true, retired: true, sector: 'food',     desc: "Legacy Quartermaster's Municipal office (superseded by Grand Guildhall)." },
    watchhouse:   { kind: 'watchhouse',   name: 'Watchhouse',      tileKey: 'WATCHHOUSE',      w: 3, h: 3, woodCost: 4, stoneCost: 5, hardwoodCost: 0, ashlarCost: 0, tier: 1, maxCount: 1, zoneRole: 'municipal', municipalOffice: true, retired: true, sector: 'security', desc: "Legacy Watch Captain's Municipal office (superseded by Grand Guildhall)." }
  },

  ESTATE_RENOVATIONS: {
    tier2: { tier: 2, name: 'Granite & Hardwood Homestead', coinCost: 12, hardwoodCost: 4, ashlarCost: 4, winterChillMult: 0.72, dailyPsyche: 4 },
    tier3: { tier: 3, name: 'Gilded Manor',                 coinCost: 24, hardwoodCost: 5, ashlarCost: 6, wealthyCoins: 36, winterChillMult: 0.60, dailyPsyche: 7 }
  },

  PLACEABLES: [
    { id: 'flower_trough',   name: 'Flower Trough',        shortName: 'Flowers',  icon: '\uD83C\uDF3A', w: 1, h: 1, cost: 15,  maxCount: 0, tileKey: 'FLOWER_TROUGH',   funAura: 10, funRadius: 5, allowTavernIndoor: false, desc: 'Passive +Fun plaza planter (diminishing returns within 6 tiles).' },
    { id: 'carved_lantern',  name: 'Carved Lantern Post',  shortName: 'Lantern',  icon: '\uD83C\uDFEE', w: 1, h: 1, cost: 15,  maxCount: 0, tileKey: 'CARVED_LANTERN',  funAura: 9,  funRadius: 5, allowTavernIndoor: false, desc: 'Weatherproof warm night lamp + passive +Fun aura.' },
    { id: 'founders_statue', name: 'Founders Statue',      shortName: 'Statue',   icon: '\uD83D\uDDFF', w: 1, h: 1, cost: 30,  maxCount: 0, tileKey: 'FOUNDERS_STATUE', funAura: 18, funRadius: 5, allowTavernIndoor: false, desc: 'Strong civic pride monument (+Fun aura, radius 5).' },
    { id: 'dice_table',      name: 'Dice & Board Table',   shortName: 'Dice',     icon: '\uD83C\uDFB2', w: 1, h: 1, cost: 35,  maxCount: 0, tileKey: 'DICE_TABLE',      funAura: 8,  funRadius: 4, allowTavernIndoor: true,  desc: 'Off-duty villagers gather to roll dice (+16..20 Fun). Fits outdoors or inside Mead Hall.' },
    { id: 'bard_stage',      name: 'Bard Stage',           shortName: 'Bard',     icon: '\uD83C\uDFB6', w: 2, h: 1, cost: 45,  maxCount: 0, tileKey: 'BARD_STAGE',      funAura: 12, funRadius: 5, allowTavernIndoor: true,  desc: '2x1 timber stage for lute performances & crowds (+18..22 Fun). Fits outdoors or inside Mead Hall.' },
    { id: 'archery_butt',    name: 'Archery Butt',         shortName: 'Archery',  icon: '\uD83C\uDFF9', w: 1, h: 2, cost: 40,  maxCount: 0, tileKey: 'ARCHERY_BUTT',    funAura: 6,  funRadius: 4, allowTavernIndoor: false, desc: '1x2 range for Hunter & Guard practice (+16 Fun) & onlookers.' },
    { id: 'hnefatafl_table', name: 'Hnefatafl Board',      shortName: 'Tafl',     icon: '\u265F\uFE0F', w: 1, h: 1, cost: 35,  maxCount: 0, tileKey: 'HNEFATAFL_TABLE', funAura: 9,  funRadius: 4, allowTavernIndoor: true,  desc: '2-player strategy board favored by Stoic, Recluse, Inquisitor & Alchemist minds.' },
    { id: 'story_firepit',   name: "Storyteller's Firepit",shortName: 'Firepit',  icon: '\uD83D\uDD25', w: 1, h: 1, cost: 40,  maxCount: 0, tileKey: 'STORY_FIREPIT',   funAura: 11, funRadius: 5, allowTavernIndoor: false, desc: 'Evening & winter warmth + tales; favored by Night Owls & cold nights.' },
    { id: 'sparring_dummy',  name: 'Sparring Dummy',       shortName: 'Dummy',    icon: '\uD83E\uDD3A', w: 1, h: 1, cost: 20,  maxCount: 0, tileKey: 'SPARRING_DUMMY',  funAura: 6,  funRadius: 4, allowTavernIndoor: false, desc: 'Cheap solo practice post favored by Watchmen, Hunters & Brawlers.' },
    { id: 'quoits_pit',      name: 'Quoits Pit',           shortName: 'Quoits',   icon: '\u2B55',       w: 1, h: 1, cost: 25,  maxCount: 0, tileKey: 'QUOITS_PIT',      funAura: 8,  funRadius: 4, allowTavernIndoor: false, desc: 'Casual 2-player ring-toss yard game favored by Commonfolk & Elders.' },
    { id: 'maypole',         name: 'Maypole',              shortName: 'Maypole',  icon: '\uD83C\uDF80', w: 1, h: 1, cost: 45,  maxCount: 0, tileKey: 'MAYPOLE',         funAura: 14, funRadius: 6, allowTavernIndoor: false, desc: 'Ribboned plaza centerpiece favored by Festive villagers, Youths & Entertainers.' },
    { id: 'bowling_lane',    name: 'Timber Bowling Lane',  shortName: 'Bowling',  icon: '\uD83C\uDFB3', w: 1, h: 1, cost: 30,  maxCount: 0, tileKey: 'BOWLING_LANE',    funAura: 10, funRadius: 4, allowTavernIndoor: true, requiresUnlockFlag: 'unlockedBowlingProp', desc: '1x1 hardwood skittles alley unlocked by Nicole Bellis (+16 Fun).' },
    { id: 'pillory',         name: 'Stocks',               shortName: 'Stocks',   icon: '\uD83C\uDF45', w: 1, h: 1, cost: 60,  maxCount: 0, tileKey: 'PILLORY',         funAura: 4,  funRadius: 4, allowTavernIndoor: false, desc: 'Public wooden stocks for petty offenders (crowds toss tomatoes!).' },
    { id: 'arena',           name: 'Dueling Arena',        shortName: 'Arena',    icon: '\u2694\uFE0F', w: 5, h: 5, cost: 100, maxCount: 0, tileKey: 'ARENA_SAND',      funAura: 8,  funRadius: 5, allowTavernIndoor: false, desc: '5x5 sanded ring for non-lethal bouts, spectators (+20 Fun) & +5 Marks.' },
    // v2.8.17: Town Decor Pack (strictly cosmetic, unlimited count, free)
    { id: 'decor_lantern',        category: 'decor', name: 'Iron Street Lantern',    shortName: 'St. Lantern', icon: '\uD83D\uDD6F\uFE0F', w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_LANTERN',        funAura: 0, funRadius: 0, walkable: true,  allowTavernIndoor: false, desc: 'Walkable street lantern casting warm flickering light at dusk & night.' },
    { id: 'decor_brazier',        category: 'decor', name: 'Stone Brazier',          shortName: 'Brazier',     icon: '\uD83D\uDD25',       w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_BRAZIER',        funAura: 0, funRadius: 0, walkable: false, allowTavernIndoor: false, desc: 'Flickering firelight bowl ideal for flanking Town Hall or Mead Hall doors.' },
    { id: 'decor_banner_post',    category: 'decor', name: 'Clan Banner Post',       shortName: 'Banner',      icon: '\uD83D\uDEA9',       w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_BANNER_POST',    funAura: 0, funRadius: 0, walkable: true,  allowTavernIndoor: false, desc: 'Walkable tall post flying a pennant tinted with active clan banner colors.' },
    { id: 'decor_flower_bed',     category: 'decor', name: 'Flower Bed',             shortName: 'Flower Bed',  icon: '\uD83C\uDF37',       w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_FLOWER_BED',     funAura: 0, funRadius: 0, walkable: true,  allowTavernIndoor: false, desc: 'Seasonal blooms: bright in Spring/Summer, muted in Fall, snow-dusted in Winter.' },
    { id: 'decor_hedge',          category: 'decor', name: 'Trimmed Hedge',          shortName: 'Hedge',       icon: '\uD83C\uDF3F',       w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_HEDGE',          funAura: 0, funRadius: 0, walkable: true,  allowTavernIndoor: false, desc: 'Walkable manicured shrub tile for lining manor yards, paths & plazas.' },
    { id: 'decor_fountain',       category: 'decor', name: 'Stone Fountain',         shortName: 'Fountain',    icon: '\u26F2',             w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_FOUNTAIN',       funAura: 0, funRadius: 0, walkable: false, allowTavernIndoor: false, desc: 'Plaza centerpiece with subtle animated water shimmer & spout crest.' },
    { id: 'decor_bench',          category: 'decor', name: 'Wooden Bench',           shortName: 'Bench',       icon: '\uD83E\uDE91',       w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_BENCH',          funAura: 0, funRadius: 0, walkable: true,  allowTavernIndoor: false, desc: 'Cozy walkable roadside or plaza wooden bench.' },
    { id: 'decor_fence',          category: 'decor', name: 'Timber Fence',           shortName: 'Fence',       icon: '\uD83E\uDEB5',       w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_FENCE',          funAura: 0, funRadius: 0, walkable: false, blocksMovement: true, allowTavernIndoor: false, desc: 'Solid auto-snapping rustic fence for shaping walkways, courtyards & park entrances.' },
    { id: 'wood_gate',            category: 'decor', name: 'Timber Gate',            shortName: 'Gate',        icon: '\uD83D\uDEAA',       w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'WOOD_GATE',            funAura: 0, funRadius: 0, walkable: true,  blocksMovement: false, allowTavernIndoor: false, desc: 'Hinged timber gate that snaps to fences — villagers pass freely while blocking wildlife.' },
    { id: 'player_road',          category: 'decor', name: 'Road / Path',            shortName: 'Road',        icon: '\uD83D\uDEE4\uFE0F', w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'PACKED_ROAD',          funAura: 0, funRadius: 0, walkable: true,  blocksMovement: false, allowTavernIndoor: false, desc: 'Click-and-drag stone-edged path. Never decays, speeds up walking, and links cleanly to roads, bridges & gates. Removable with Clear.' },
    { id: 'decor_signpost',       category: 'decor', name: 'Wooden Signpost',        shortName: 'Signpost',    icon: '\uD83E\uDEA7',       w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_SIGNPOST',       funAura: 0, funRadius: 0, walkable: true,  allowTavernIndoor: false, desc: 'Classic walkable crossroads directional signpost.' },
    { id: 'decor_barrel_cluster', category: 'decor', name: 'Barrel & Crate Cluster', shortName: 'Barrels',     icon: '\uD83D\uDEE2\uFE0F', w: 1, h: 1, cost: 0, maxCount: 0, tileKey: 'DECOR_BARREL_CLUSTER', funAura: 0, funRadius: 0, walkable: true,  allowTavernIndoor: false, desc: 'Walkable lived-in barrels & crates for Craft yards, Granaries & alleys.' }
  ],

  SYNDICATE_NAMES: [
    'Ashen Coin', 'Black Ledger', 'Briar Syndicate', 'Cinder Knives',
    'Hollow Lantern', 'Iron Debtors', 'Night Tithe', 'Pale Toll'
  ],

  PEDDLER_NAMES: [
    'Bramwell', 'Hilde', 'Corvus', 'Maren',
    'Oskar', 'Sybilla', 'Tamsin', 'Vesper'
  ],

  CULT_NAMES: [
    'Dusk Vigil', 'Hollow Choir', 'Ember Witness', 'Pale Solstice',
    'Shroud of Ash', 'Twilight Pact', 'Veiled Hearth', 'Waking Eclipse'
  ],

  // Optional starter priority list (easy to hand-edit!):
  // Accepts objects like { name: 'Ariel', gender: 'F' }, { name: 'Justin', gender: 'M' }, { name: 'Josh', gender: 'M' }
  // OR shorthand strings like 'Ariel:F', 'Justin:M', 'Josh:M'.
  CUSTOM_NAMES: [
    // { name: 'Ariel', gender: 'F' },
    // { name: 'Justin', gender: 'M' },
    // { name: 'Josh', gender: 'M' },
  ],

  NAMES_MALE: [
    'Alder', 'Corin', 'Dael', 'Fenn', 'Garrick', 'Hollis', 'Joren', 'Kael',
    'Nolan', 'Orin', 'Perrin', 'Quinn', 'Rowan', 'Soren', 'Vane', 'Zev',
    'Ash', 'Bram', 'Dorian', 'Flint', 'Hale', 'Jude', 'Josh', 'Justin',
    'Alaric', 'Baird', 'Beren', 'Caelen', 'Calder', 'Cassian', 'Cedric', 'Darian',
    'Draven', 'Eamon', 'Edric', 'Eldon', 'Emrys', 'Evander', 'Faelan', 'Galen',
    'Gideon', 'Gunnar', 'Hadrian', 'Halvar', 'Idris', 'Jorik', 'Kaelen', 'Kestrel',
    'Kieran', 'Leif', 'Linden', 'Lorcan', 'Lucian', 'Magnus', 'Malakor', 'Merek',
    'Niall', 'Osric', 'Oswin', 'Phelan', 'Ragnar', 'Ronan', 'Rook', 'Silas',
    'Stellan', 'Thane', 'Theron', 'Torin', 'Tormund', 'Ulric', 'Wulfric', 'Wystan',
    'Yorick', 'Aelfric', 'Ansel', 'Arden', 'Arne', 'Arvid', 'Asbjorn', 'Athel',
    'Audun', 'Balder', 'Balthazar', 'Bastian', 'Beorn', 'Bertram', 'Birger', 'Borin',
    'Brand', 'Breccan', 'Cadoc', 'Cathal', 'Cerdic', 'Ciaran', 'Colm', 'Conall',
    'Corvus', 'Dagr', 'Declan', 'Drystan', 'Dunstan', 'Eadgar', 'Eadric', 'Ebbe',
    'Egil', 'Einar', 'Eirik', 'Elric', 'Enda', 'Erlend', 'Erling', 'Esben',
    'Ewan', 'Eyvind', 'Falk', 'Fenris', 'Fergus', 'Finnian', 'Fionn', 'Folke',
    'Freyr', 'Frode', 'Garth', 'Gavin', 'Gethin', 'Godfrey', 'Godwin', 'Gorm',
    'Grim', 'Guthrie', 'Hakon', 'Halden', 'Halldor', 'Harald', 'Hawthorn', 'Henrik',
    'Hereward', 'Holger', 'Hrolf', 'Hugin', 'Ivar', 'Ivor', 'Jarl', 'Jarvis',
    'Jonas', 'Jorah', 'Jorin', 'Kaspar', 'Kenric', 'Ketil', 'Kjell', 'Knut',
    'Krag', 'Kristen', 'Laird', 'Leifur', 'Lief', 'Lochlan', 'Lothar', 'Ludvig',
    'Maddock', 'Malkin', 'Marius', 'Mirek', 'Mordecai', 'Morgan', 'Munin', 'Nils',
    'Njord', 'Oddvar', 'Odin', 'Olaf', 'Olav', 'Olen', 'Orm', 'Orvar',
    'Osmund', 'Oswald', 'Otis', 'Ottar', 'Ove', 'Padraig', 'Raimund', 'Ralf',
    'Randolph', 'Rasmus', 'Raoul', 'Reidar', 'Rhys', 'Roald', 'Roar', 'Roderick',
    'Roland', 'Rory', 'Runar', 'Rupert', 'Sander', 'Seamus', 'Seward', 'Sigmund',
    'Sigurd', 'Sindre', 'Stig', 'Storm', 'Sturla', 'Svend', 'Sverre', 'Taran',
    'Tarek', 'Tarkin', 'Teague', 'Tiernan', 'Torben', 'Tristan', 'Trygve', 'Tybalt',
    'Uffe', 'Valdemar', 'Vali', 'Varg', 'Vemund', 'Viggo', 'Vilhelm', 'Vitus',
    'Walden', 'Warden', 'Wayland', 'Wilfred', 'Wolfram', 'Yngvar', 'Zander'
  ],

  NAMES_FEMALE: [
    'Ariel', 'Iris', 'Solveig', 'Miriam', 'Astrid', 'Rigmor', 'Salome', 'Sorcha',
    'Petra', 'Orla', 'Revna', 'Kelda', 'Willa', 'Agnes', 'Aveline', 'Samira',
    'Valka', 'Nanna', 'Melisende', 'Giselle', 'Bryn', 'Elara', 'Lyra', 'Maren',
    'Talia', 'Wren', 'Yara', 'Cora', 'Elowen', 'Greta', 'Ivy', 'Kira',
    'Lark', 'Brigid', 'Dagmar', 'Edda', 'Eira', 'Enid', 'Freya', 'Hester',
    'Ingrid', 'Isolde', 'Linnea', 'Maeve', 'Morwen', 'Nadia', 'Nyx', 'Odette',
    'Rhian', 'Runa', 'Sabine', 'Sable', 'Selene', 'Seren', 'Sigrid', 'Sylvi',
    'Tamsin', 'Vesper', 'Ysolde', 'Aeliana', 'Ailith', 'Alva', 'Bodil', 'Branwen',
    'Camille', 'Carys', 'Cyra', 'Deirdre', 'Edith', 'Elin', 'Elys', 'Estrid',
    'Farah', 'Fianna', 'Frida', 'Gerda', 'Gudrun', 'Gunnvor', 'Gwyneth', 'Heida',
    'Helga', 'Hilda', 'Hildur', 'Ida', 'Kari', 'Katla', 'Laelia', 'Leocadia',
    'Liv', 'Lovisa', 'Magda', 'Malin', 'Marenna', 'Matilda', 'Mildred', 'Moira',
    'Morag', 'Nessa', 'Nora', 'Oda', 'Olwen', 'Ragna', 'Ragnhild', 'Rosamund',
    'Saffron', 'Saga', 'Signe', 'Siobhan', 'Skadi', 'Sunniva', 'Sybil', 'Thyra',
    'Tove', 'Turid', 'Una', 'Unni', 'Valdis', 'Vedis', 'Winifred', 'Ylva',
    'Yrsa', 'Zora', 'Aria', 'Clara', 'Elena', 'Flora', 'Helena', 'Juno',
    'Luna', 'Mara', 'Sera'
  ],

  NAMES: [],

  NAME_PREFIXES: [
    'Al', 'Ar', 'As', 'Bal', 'Bar', 'Bel', 'Ber', 'Bor', 'Bran', 'Bryn',
    'Cal', 'Cor', 'Cym', 'Dag', 'Dal', 'Dar', 'Dor', 'Drav', 'Dun', 'Ed',
    'Eir', 'El', 'Em', 'Er', 'Fael', 'Fen', 'Fin', 'For', 'Gal', 'Gar',
    'Grim', 'Gun', 'Hal', 'Har', 'Hel', 'Her', 'Hild', 'Hol', 'Id', 'Ing',
    'Is', 'Jor', 'Kael', 'Kar', 'Kel', 'Kier', 'Kor', 'Loch', 'Lor', 'Mal',
    'Mar', 'Mor', 'Nor', 'Od', 'Or', 'Os', 'Rag', 'Rav', 'Ren', 'Rhon',
    'Sig', 'Sol', 'Sor', 'Stel', 'Tor', 'Ul', 'Val', 'Var', 'Vig', 'Wul'
  ],

  NAME_SUFFIXES: [
    'a', 'ald', 'an', 'ar', 'ard', 'ben', 'bjorn', 'brand', 'da', 'dan',
    'dar', 'dis', 'dor', 'drid', 'en', 'er', 'eric', 'eth', 'fast', 'fin',
    'frey', 'frid', 'gard', 'gar', 'ger', 'grim', 'gunn', 'hal', 'hild', 'ia',
    'ic', 'id', 'ik', 'il', 'in', 'ir', 'is', 'la', 'leif', 'len',
    'lin', 'lor', 'mar', 'mir', 'mond', 'mund', 'na', 'nar', 'nor', 'ny',
    'olf', 'on', 'or', 'ora', 'ric', 'rid', 'rik', 'run', 'sa', 'sten',
    'ulf', 'var', 'ven', 'ver', 'vig', 'win', 'wyn', 'ya', 'yn'
  ]
};

// v1.7.8a: Prebaked flat Uint8Array tile-flag LUT indexed by tile ID (O(1), zero allocation)
Sim.TILE_FLAGS = {
  WALL:            1 << 0, // WOOD_WALL | STONE_WALL | IRON_BAR_WALL | HARDWOOD_WALL | ASHLAR_WALL
  SOLID_WALL:      1 << 1, // Solid opaque walls (excludes IRON_BAR_WALL barred windows)
  HOUSE_DOOR:      1 << 2, // WOOD_DOOR | IRON_DOOR (residential/interior doors — NEVER CELL_DOOR)
  ANY_DOOR:        1 << 3, // WOOD_DOOR | IRON_DOOR | CELL_DOOR
  RESOURCE_NODE:   1 << 4, // TREE | BERRY_BUSH | STONE_NODE | IRON_ORE | IRONWOOD_TREE | GRANITE_NODE
  HARD_OBSTACLE:   1 << 5, // STONE_NODE | IRON_ORE | IRONWOOD_TREE | GRANITE_NODE
  SPECIALIST_PROP: 1 << 6, // SEED_LEDGER | CASE_LEDGER | MORGUE_SLAB | FORGE_LEDGER | BLOOMERY | ANVIL | ARMORY_RACK
  STORAGE:         1 << 7  // WOOD_CRATE | DRYING_RACK | STONE_GRANARY
};

Sim.TILE_FLAG_LUT = new Uint8Array(128);
Sim.FORBIDDEN_SLEEP_LUT = new Uint8Array(128);
Sim.bakeTileFlagLut = function bakeTileFlagLut() {
  const lut = Sim.TILE_FLAG_LUT;
  const fLut = Sim.FORBIDDEN_SLEEP_LUT;
  lut.fill(0);
  fLut.fill(0);
  const F = Sim.TILE_FLAGS;
  const tiles = Sim.CONFIG && Sim.CONFIG.TILES;
  if (!tiles) return lut;
  const forbiddenMask = F.WALL | F.ANY_DOOR | F.SPECIALIST_PROP | F.STORAGE;
  for (const key in tiles) {
    const td = tiles[key];
    if (!td || typeof td.id !== 'number' || td.id < 0 || td.id >= lut.length) continue;
    let mask = 0;
    if (td.isWall) mask |= F.WALL;
    if (td.isSolidWall) mask |= F.SOLID_WALL;
    if (td.isHouseDoor) mask |= F.HOUSE_DOOR;
    if (td.isDoor || td.isHouseDoor || td.isCellDoor) mask |= F.ANY_DOOR;
    if (td.isResourceNode) mask |= F.RESOURCE_NODE;
    if (td.isHardObstacle) mask |= F.HARD_OBSTACLE;
    if (td.isSpecialistProp) mask |= F.SPECIALIST_PROP;
    if (td.isStorageTile || td.isStorage) mask |= F.STORAGE;
    lut[td.id] = mask;
    if ((mask & forbiddenMask) !== 0) {
      fLut[td.id] = 1;
    }
  }
  const extraForbidden = [
    tiles.HEARTH, tiles.CAMPFIRE, tiles.LOFT_STAIRS,
    tiles.MORGUE_SLAB, tiles.SEED_LEDGER, tiles.CASE_LEDGER,
    tiles.FORGE_LEDGER, tiles.BLOOMERY, tiles.ANVIL, tiles.ARMORY_RACK,
    tiles.ALEMBIC, tiles.APOTHECARY_SHELF, tiles.ALCHEMY_LEDGER,
    tiles.BREWING_VAT, tiles.TAVERN_TABLE, tiles.BAR_COUNTER,
    tiles.MEMORIAL, tiles.DICE_TABLE, tiles.BARD_STAGE, tiles.PILLORY
  ];
  for (let i = 0; i < extraForbidden.length; i++) {
    const td = extraForbidden[i];
    if (td && typeof td.id === 'number' && td.id >= 0 && td.id < fLut.length) {
      fLut[td.id] = 1;
    }
  }
  return lut;
};
Sim.bakeTileFlagLut();

Sim.CONFIG.SEASONAL_DECOR = Object.create(null);
Sim.CONFIG.SEASONAL_DECOR_BY_NUM = [];
if (Array.isArray(Sim.CONFIG.SEASONAL_DECOR_LIST)) {
  for (let i = 0; i < Sim.CONFIG.SEASONAL_DECOR_LIST.length; i++) {
    const sd = Sim.CONFIG.SEASONAL_DECOR_LIST[i];
    Sim.CONFIG.SEASONAL_DECOR[sd.id] = sd;
    Sim.CONFIG.SEASONAL_DECOR_BY_NUM[sd.kindId] = sd;
  }
}

Sim.getTileFlags = function getTileFlags(tpOrTile) {
  if (!tpOrTile) return 0;
  const id = typeof tpOrTile.id === 'number'
    ? tpOrTile.id
    : (tpOrTile.type && typeof tpOrTile.type.id === 'number'
      ? tpOrTile.type.id
      : (typeof tpOrTile === 'number' ? tpOrTile : -1));
  return (id >= 0 && id < 128) ? Sim.TILE_FLAG_LUT[id] : 0;
};

Sim.isWallTile = function isWallTile(tpOrTile) {
  return (Sim.getTileFlags(tpOrTile) & 1) !== 0;
};
Sim.isSolidWallTile = function isSolidWallTile(tpOrTile) {
  return (Sim.getTileFlags(tpOrTile) & 2) !== 0;
};
Sim.isHouseDoorTile = function isHouseDoorTile(tpOrTile) {
  return (Sim.getTileFlags(tpOrTile) & 4) !== 0;
};
Sim.isAnyDoorTile = function isAnyDoorTile(tpOrTile) {
  return (Sim.getTileFlags(tpOrTile) & 8) !== 0;
};
Sim.isResourceNodeTile = function isResourceNodeTile(tpOrTile) {
  return (Sim.getTileFlags(tpOrTile) & 16) !== 0;
};
Sim.isHardObstacleTile = function isHardObstacleTile(tpOrTile) {
  return (Sim.getTileFlags(tpOrTile) & 32) !== 0;
};
Sim.isSpecialistPropTile = function isSpecialistPropTile(tpOrTile) {
  return (Sim.getTileFlags(tpOrTile) & 64) !== 0;
};
Sim.isStorageTile = function isStorageTile(tpOrTile) {
  return (Sim.getTileFlags(tpOrTile) & 128) !== 0;
};

Sim.isForbiddenSleepTile = function isForbiddenSleepTile(tpOrTile) {
  if (!tpOrTile) return true;
  const id = typeof tpOrTile.id === 'number'
    ? tpOrTile.id
    : (tpOrTile.type && typeof tpOrTile.type.id === 'number'
      ? tpOrTile.type.id
      : (typeof tpOrTile === 'number' ? tpOrTile : -1));
  return (id < 0 || id >= 128) ? true : Sim.FORBIDDEN_SLEEP_LUT[id] === 1;
};

Sim.computeEntertainmentSessionTicks = function computeEntertainmentSessionTicks(simSpeed = 1, fps = 60) {
  const effFps = Math.max(30, Math.min(144, fps || 60));
  const effSpeed = Math.max(0.5, simSpeed || 1);
  const ticksPerSec = (effFps / 18) * effSpeed;
  return Math.max(8, Math.min(140, Math.round(2.7 * ticksPerSec)));
};

Sim.getMapArchetypeLabel = function getMapArchetypeLabel(id) {
  const list = Sim.CONFIG && Sim.CONFIG.MAP_ARCHETYPES;
  if (Array.isArray(list)) {
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i].name;
    }
  }
  return 'Classic River Valley';
};

Sim.RECENT_NAMES_KEY = 'emergent_sim_recent_names_v1';
Sim.CONFIG.NAMES = Sim.CONFIG.NAMES_MALE.concat(Sim.CONFIG.NAMES_FEMALE);
Sim.NAME_GENDER_MAP = Object.create(null);

Sim.parseCustomNameEntry = function parseCustomNameEntry(entry) {
  if (!entry) return null;
  let rawName = '';
  let gender = '';
  if (typeof entry === 'object') {
    rawName = String(entry.name || '');
    const g = String(entry.gender || '').trim().toUpperCase();
    if (g === 'F' || g === 'FEMALE') gender = 'F';
    else if (g === 'M' || g === 'MALE') gender = 'M';
  } else {
    const s = String(entry).trim();
    const m = s.match(/^([^:]+?)\s*:\s*([FfMm]|female|male)$/i);
    if (m) {
      rawName = m[1];
      gender = m[2][0].toUpperCase();
    } else {
      rawName = s;
    }
  }
  const cleanName = rawName.replace(/\s+/g, ' ').trim().slice(0, 18);
  if (!cleanName) return null;
  return { name: cleanName, gender };
};

Sim.registerCustomNameGender = function registerCustomNameGender(rawName, gender) {
  if (!rawName) return;
  const g = String(gender || '').trim().toUpperCase();
  if (g !== 'F' && g !== 'M') return;
  const base = String(rawName).trim().split(/\s+/)[0].replace(/[^A-Za-z]/g, '').toLowerCase();
  if (base) Sim.NAME_GENDER_MAP[base] = g;
};

Sim.rebuildNameGenderMap = function rebuildNameGenderMap() {
  const map = Sim.NAME_GENDER_MAP;
  for (const k in map) delete map[k];
  const mList = Sim.CONFIG.NAMES_MALE || [];
  for (let i = 0; i < mList.length; i++) {
    const base = String(mList[i]).trim().split(/\s+/)[0].replace(/[^A-Za-z]/g, '').toLowerCase();
    if (base) map[base] = 'M';
  }
  const fList = Sim.CONFIG.NAMES_FEMALE || [];
  for (let i = 0; i < fList.length; i++) {
    const base = String(fList[i]).trim().split(/\s+/)[0].replace(/[^A-Za-z]/g, '').toLowerCase();
    if (base) map[base] = 'F';
  }
  // Explicitly enforce priority custom starter entries (overrides pooled defaults)
  const cfgCustom = Sim.CONFIG.CUSTOM_NAMES || [];
  for (let i = 0; i < cfgCustom.length; i++) {
    const p = Sim.parseCustomNameEntry(cfgCustom[i]);
    if (p && p.gender) Sim.registerCustomNameGender(p.name, p.gender);
  }
  // Also preserve explicit tags saved in localStorage custom names
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(Sim.CUSTOM_NAMES_KEY || 'emergent_sim_custom_names_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        const list = (parsed && Array.isArray(parsed.names)) ? parsed.names : [];
        for (let i = 0; i < list.length; i++) {
          const p = Sim.parseCustomNameEntry(list[i]);
          if (p && p.gender) Sim.registerCustomNameGender(p.name, p.gender);
        }
      }
    }
  } catch (_) { /* ignore storage errors */ }
  return map;
};

Sim.CUSTOM_NAMES_KEY = 'emergent_sim_custom_names_v1';
Sim.rebuildNameGenderMap();

Sim.isValidGeneratedName = function isValidGeneratedName(prefix, suffix, full) {
  if (!prefix || !suffix || !full) return false;
  if (full.length < 4 || full.length > 11) return false;
  const pLast = prefix.slice(-1).toLowerCase();
  const sFirst = suffix[0].toLowerCase();
  const isVowel = (ch) => ch === 'a' || ch === 'e' || ch === 'i' || ch === 'o' || ch === 'u' || ch === 'y';

  if (pLast === sFirst) return false;
  const seam = pLast + sFirst;
  if (!isVowel(pLast) && !isVowel(sFirst)) {
    const allowedClusters = /^(st|nd|ld|ng|rd|rm|rn|rt|rv|rk|rl|sk|sl|sn|sp|sw|tr|dr|br|cr|fr|gr|kr|pr|th|gh|wh|ln|lm|lv|lf|rw|rb|rg|rh|rs)$/;
    if (!allowedClusters.test(seam)) return false;
  }
  const low = full.toLowerCase();
  if (/[aeiouy]{3}/.test(low)) return false;
  const consMatch = low.match(/[^aeiouy]{3,}/g);
  if (consMatch) {
    for (let i = 0; i < consMatch.length; i++) {
      const c = consMatch[i];
      if (c.length > 3) return false;
      if (!/^(str|ndr|ldr|ngr|lfr|rgr|rnh|rth|lth|nth|rst|ldn|bj|fjr|rnv|rnw|skj)$/.test(c)) return false;
    }
  }
  return true;
};

Sim.shuffleArrayInPlace = function shuffleArrayInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
};

Sim.loadRecentNames = function loadRecentNames() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(Sim.RECENT_NAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string' && s.length > 0).slice(-60) : [];
  } catch (_) {
    return [];
  }
};

Sim.recordRecentName = function recordRecentName(name) {
  if (!name) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const list = Sim.loadRecentNames();
    const idx = list.indexOf(name);
    if (idx !== -1) list.splice(idx, 1);
    list.push(name);
    while (list.length > 60) list.shift();
    localStorage.setItem(Sim.RECENT_NAMES_KEY, JSON.stringify(list));
  } catch (_) { /* ignore storage errors */ }
};

Sim.sanitizeCustomNamesInput = function sanitizeCustomNamesInput(rawInputOrArray) {
  const tokens = Array.isArray(rawInputOrArray)
    ? rawInputOrArray
    : String(rawInputOrArray || '').split(/[\r\n,;]+/);
  const seen = Object.create(null);
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const parsed = Sim.parseCustomNameEntry(tokens[i]);
    if (!parsed || !parsed.name) continue;
    const key = parsed.name.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    if (parsed.gender) Sim.registerCustomNameGender(parsed.name, parsed.gender);
    out.push(parsed.name);
  }
  return out;
};

Sim.getCustomNameConfig = function getCustomNameConfig() {
  const cfgList = [];
  const cfgTagged = [];
  const cfgEntries = Sim.CONFIG.CUSTOM_NAMES || [];
  for (let i = 0; i < cfgEntries.length; i++) {
    const p = Sim.parseCustomNameEntry(cfgEntries[i]);
    if (!p) continue;
    if (p.gender) Sim.registerCustomNameGender(p.name, p.gender);
    cfgList.push(p.name);
    cfgTagged.push(p.gender ? `${p.name}:${p.gender}` : p.name);
  }
  try {
    if (typeof localStorage === 'undefined') return { names: cfgList, taggedLines: cfgTagged, mode: 'founders' };
    const raw = localStorage.getItem(Sim.CUSTOM_NAMES_KEY);
    if (!raw) return { names: cfgList, taggedLines: cfgTagged, mode: 'founders' };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { names: cfgList, taggedLines: cfgTagged, mode: 'founders' };
    const mode = parsed.mode === 'mixed' ? 'mixed' : 'founders';
    const rawItems = Array.isArray(parsed.names) ? parsed.names : [];
    const seen = Object.create(null);
    const names = [];
    const taggedLines = [];
    const pushItem = (entry) => {
      const p = Sim.parseCustomNameEntry(entry);
      if (!p) return;
      const key = p.name.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      if (p.gender) Sim.registerCustomNameGender(p.name, p.gender);
      names.push(p.name);
      taggedLines.push(p.gender ? `${p.name}:${p.gender}` : p.name);
    };
    for (let i = 0; i < rawItems.length; i++) pushItem(rawItems[i]);
    for (let i = 0; i < cfgEntries.length; i++) pushItem(cfgEntries[i]);
    return { names, taggedLines, mode };
  } catch (_) {
    return { names: cfgList, taggedLines: cfgTagged, mode: 'founders' };
  }
};

Sim.saveCustomNameConfig = function saveCustomNameConfig(rawInputOrArray, mode = 'founders') {
  const tokens = Array.isArray(rawInputOrArray)
    ? rawInputOrArray
    : String(rawInputOrArray || '').split(/[\r\n,;]+/);
  const seen = Object.create(null);
  const storedRaw = [];
  const cleanNames = [];
  for (let i = 0; i < tokens.length; i++) {
    const p = Sim.parseCustomNameEntry(tokens[i]);
    if (!p) continue;
    const key = p.name.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    storedRaw.push(p.gender ? `${p.name}:${p.gender}` : p.name);
    cleanNames.push(p.name);
  }
  const cleanMode = mode === 'mixed' ? 'mixed' : 'founders';
  const payload = { names: storedRaw, mode: cleanMode };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(Sim.CUSTOM_NAMES_KEY, JSON.stringify(payload));
    }
  } catch (_) { /* ignore storage errors */ }
  Sim.rebuildNameGenderMap();
  return { names: cleanNames, taggedLines: storedRaw, mode: cleanMode };
};

Sim.getGeneratedNamePool = function getGeneratedNamePool() {
  if (Sim._cachedGeneratedNames) return Sim._cachedGeneratedNames;
  const curatedSet = Object.create(null);
  const curated = Sim.CONFIG.NAMES || [];
  for (let i = 0; i < curated.length; i++) {
    curatedSet[curated[i].toLowerCase()] = true;
  }
  const prefixes = Sim.CONFIG.NAME_PREFIXES || [];
  const suffixes = Sim.CONFIG.NAME_SUFFIXES || [];
  const seen = Object.create(null);
  const out = [];
  for (let i = 0; i < prefixes.length; i++) {
    const p = prefixes[i];
    for (let j = 0; j < suffixes.length; j++) {
      const s = suffixes[j];
      const combined = p + s;
      const cap = combined[0].toUpperCase() + combined.slice(1).toLowerCase();
      const key = cap.toLowerCase();
      if (curatedSet[key] || seen[key]) continue;
      if (!Sim.isValidGeneratedName(p, s, cap)) continue;
      seen[key] = true;
      out.push(cap);
    }
  }
  Sim._cachedGeneratedNames = out;
  return out;
};

Sim.buildWorldNameDeck = function buildWorldNameDeck(world = null) {
  const recentList = Sim.loadRecentNames();
  const recentSet = Object.create(null);
  for (let i = 0; i < recentList.length; i++) recentSet[recentList[i].toLowerCase()] = true;

  const customCfg = Sim.getCustomNameConfig();
  const customNames = customCfg.names.slice();
  const customSet = Object.create(null);
  for (let i = 0; i < customNames.length; i++) customSet[customNames[i].toLowerCase()] = true;

  const founderQueue = customCfg.mode === 'founders'
    ? Sim.shuffleArrayInPlace(customNames.slice())
    : [];

  const curated = Sim.CONFIG.NAMES || [];
  const generated = Sim.getGeneratedNamePool();

  const unseenCurated = [];
  const seenCurated = [];
  for (let i = 0; i < curated.length; i++) {
    const nm = curated[i];
    if (customSet[nm.toLowerCase()]) continue;
    if (recentSet[nm.toLowerCase()]) seenCurated.push(nm);
    else unseenCurated.push(nm);
  }
  if (customCfg.mode === 'mixed') {
    for (let i = 0; i < customNames.length; i++) {
      const nm = customNames[i];
      if (recentSet[nm.toLowerCase()]) seenCurated.push(nm);
      else unseenCurated.push(nm);
    }
  }

  const unseenGen = [];
  const seenGen = [];
  for (let i = 0; i < generated.length; i++) {
    const nm = generated[i];
    if (customSet[nm.toLowerCase()]) continue;
    if (recentSet[nm.toLowerCase()]) seenGen.push(nm);
    else unseenGen.push(nm);
  }

  Sim.shuffleArrayInPlace(unseenCurated);
  Sim.shuffleArrayInPlace(unseenGen);
  Sim.shuffleArrayInPlace(seenCurated);
  Sim.shuffleArrayInPlace(seenGen);

  // Deal priority: unseen curated + mixed custom -> unseen syllabic -> recently-used curated -> recently-used syllabic
  // Because pop() draws from the end, push lower-priority pools first and higher-priority pools last!
  const drawStack = [];
  for (let i = seenGen.length - 1; i >= 0; i--) drawStack.push(seenGen[i]);
  for (let i = seenCurated.length - 1; i >= 0; i--) drawStack.push(seenCurated[i]);
  for (let i = unseenGen.length - 1; i >= 0; i--) drawStack.push(unseenGen[i]);
  for (let i = unseenCurated.length - 1; i >= 0; i--) drawStack.push(unseenCurated[i]);

  const deck = {
    mode: customCfg.mode,
    founderQueue: founderQueue.reverse(), // pop() deals index 0 first cleanly
    drawStack,
    totalCombinations: curated.length + generated.length + customNames.length
  };
  if (world) world._nameDeck = deck;
  return deck;
};

Sim.syncCustomNamesIntoWorld = function syncCustomNamesIntoWorld(world) {
  if (!world) return;
  const deck = world._nameDeck || Sim.buildWorldNameDeck(world);
  const customCfg = Sim.getCustomNameConfig();
  deck.mode = customCfg.mode;
  const existingSet = Object.create(null);
  if (deck.founderQueue) {
    for (let i = 0; i < deck.founderQueue.length; i++) existingSet[deck.founderQueue[i].toLowerCase()] = true;
  }
  if (customCfg.mode === 'founders') {
    const fresh = [];
    for (let i = 0; i < customCfg.names.length; i++) {
      fresh.push(customCfg.names[i]);
    }
    deck.founderQueue = Sim.shuffleArrayInPlace(fresh).reverse();
  } else {
    deck.founderQueue = [];
    for (let i = 0; i < customCfg.names.length; i++) {
      const nm = customCfg.names[i];
      if (!deck.drawStack.includes(nm)) {
        const idx = Math.floor(Math.random() * (deck.drawStack.length + 1));
        deck.drawStack.splice(idx, 0, nm);
      }
    }
  }
};

// Prefer names from the shuffled depletion deck not currently held by living NPCs AND not deceased within 30 days
Sim.pickUniqueName = function pickUniqueName(npcs, world = null, opts = null) {
  const deck = (world && world._nameDeck)
    ? world._nameDeck
    : Sim.buildWorldNameDeck(world);
  const curDay = world ? (world.day || 1) : 1;
  const recentDead = (world && world.recentDeathsByName) ? world.recentDeathsByName : null;
  const isFounderOrMigrant = Boolean(
    (opts && opts.isFounderOrMigrant) ||
    (world && world.tickCount === 0)
  );
  const wantGender = (opts && (opts.gender === 'F' || opts.gender === 'M')) ? opts.gender : '';

  const isAvailable = (candidate, ignoreRecentDead = false) => {
    if (!candidate) return false;
    if (!ignoreRecentDead && recentDead && recentDead[candidate] !== undefined && (curDay - recentDead[candidate]) <= 30) {
      return false;
    }
    if (npcs) {
      for (let i = 0; i < npcs.length; i++) {
        if (npcs[i] && npcs[i].alive && npcs[i].name === candidate) {
          return false;
        }
      }
    }
    return true;
  };

  const matchesGender = (candidate) => {
    if (!wantGender) return true;
    const base = String(candidate).trim().split(/\s+/)[0].replace(/[^A-Za-z]/g, '').toLowerCase();
    const mapped = Sim.NAME_GENDER_MAP ? Sim.NAME_GENDER_MAP[base] : '';
    if (mapped) return mapped === wantGender;
    if (Sim.Appearances && Sim.Appearances.getGenderForName) {
      return Sim.Appearances.getGenderForName(candidate) === wantGender;
    }
    return true;
  };

  if (isFounderOrMigrant && deck.founderQueue && deck.founderQueue.length > 0) {
    while (deck.founderQueue.length > 0) {
      const cand = deck.founderQueue.pop();
      if (isAvailable(cand, false)) {
        Sim.recordRecentName(cand);
        return cand;
      }
    }
  }

  // If explicit gender requested, pull from the matching curated gender pool first for guaranteed exact M/F accuracy
  if (wantGender) {
    const gPool = wantGender === 'F' ? (Sim.CONFIG.NAMES_FEMALE || []) : (Sim.CONFIG.NAMES_MALE || []);
    if (gPool.length > 0) {
      const start = Math.floor(Math.random() * gPool.length);
      for (let k = 0; k < gPool.length; k++) {
        const cand = gPool[(start + k) % gPool.length];
        if (isAvailable(cand, false)) {
          Sim.recordRecentName(cand);
          return cand;
        }
      }
    }
  }

  // If deck somehow ran low after thousands of births, rebuild it fresh
  if (!deck.drawStack || deck.drawStack.length === 0) {
    const rebuilt = Sim.buildWorldNameDeck(world);
    deck.drawStack = rebuilt.drawStack;
  }

  const skipped = [];
  while (deck.drawStack.length > 0) {
    const cand = deck.drawStack.pop();
    if (isAvailable(cand, false)) {
      if (!matchesGender(cand)) { skipped.push(cand); continue; }
      for (let si = skipped.length - 1; si >= 0; si--) deck.drawStack.push(skipped[si]);
      Sim.recordRecentName(cand);
      return cand;
    }
  }
  for (let si = skipped.length - 1; si >= 0; si--) deck.drawStack.push(skipped[si]);

  // Fallback pass allowing names deceased < 30d ago as long as no living NPC holds them
  const curated = wantGender === 'F'
    ? (Sim.CONFIG.NAMES_FEMALE || Sim.CONFIG.NAMES)
    : (wantGender === 'M' ? (Sim.CONFIG.NAMES_MALE || Sim.CONFIG.NAMES) : Sim.CONFIG.NAMES);
  const start = Math.floor(Math.random() * curated.length);
  for (let k = 0; k < curated.length; k++) {
    const cand = curated[(start + k) % curated.length];
    if (isAvailable(cand, true)) {
      Sim.recordRecentName(cand);
      return cand;
    }
  }

  return `${curated[start]} II`;
};

// v2.2.3b: Shared human-readable item formatting & duplicate grouping (camelCase + snake_case)
Sim.formatItemName = function formatItemName(raw) {
  if (!raw) return '';
  let s = String(raw).trim();
  if (!s) return '';
  s = s.replace(/_/g, ' ');
  s = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  s = s.replace(/\s+/g, ' ').toLowerCase();
  return s;
};

Sim.formatItemList = function formatItemList(items) {
  if (!items) return '';
  const arr = Array.isArray(items) ? items : [items];
  const counts = Object.create(null);
  const order = [];
  for (let i = 0; i < arr.length; i++) {
    let raw = arr[i];
    if (raw === null || raw === undefined) continue;
    let s = String(raw).trim();
    if (!s) continue;
    let n = 1;
    const m = s.match(/^(\d+)\s*[x×]\s+(.+)$/i);
    if (m) {
      n = Math.max(1, parseInt(m[1], 10) || 1);
      s = m[2];
    }
    const name = Sim.formatItemName(s);
    if (!name) continue;
    if (counts[name] === undefined) {
      counts[name] = 0;
      order.push(name);
    }
    counts[name] += n;
  }
  const out = [];
  for (let i = 0; i < order.length; i++) {
    const nm = order[i];
    const c = counts[nm];
    out.push(c > 1 ? `${c}\u00d7 ${nm}` : nm);
  }
  return out.join(', ');
};

// v2.8.0 / v2.8.4: District Zoning ("Town-Planning") constants & palette
Sim.ZONES = Object.freeze({
  UNZONED: 0,
  PLAZA: 1,
  ESTATES: 2,
  CRAFT: 3,
  COMMONS: 4,
  MUNICIPAL: 5
});

Sim.ZONE_META = Object.freeze({
  0: Object.freeze({ id: 0, key: 'unzoned',   name: 'Unzoned (Free-for-All)', shortName: 'Unzoned',   color: '#64748b', fill: 'rgba(100, 116, 139, 0.0)',  border: 'rgba(148, 163, 184, 0.35)', desc: 'Free-for-all building without zoning preference.' }),
  1: Object.freeze({ id: 1, key: 'plaza',     name: 'Revelry / Plaza',        shortName: 'Plaza',     color: '#f59e0b', fill: 'rgba(245, 158, 11, 0.24)',  border: '#fbbf24', desc: 'Mead Hall, market stalls, arena, archery, bard stage & festival decor; discourages private homes.' }),
  2: Object.freeze({ id: 2, key: 'estates',   name: 'Estates / Residential',  shortName: 'Estates',   color: '#38bdf8', fill: 'rgba(56, 189, 248, 0.22)',  border: '#7dd3fc', desc: 'Magnet for cottages, longhouses & manors; discourages noisy industry.' }),
  3: Object.freeze({ id: 3, key: 'craft',     name: 'Craft / Industry',       shortName: 'Craft',     color: '#ea580c', fill: 'rgba(234, 88, 12, 0.24)',   border: '#fb923c', desc: 'Magnet for drying racks, granaries, forges & outdoor storage.' }),
  4: Object.freeze({ id: 4, key: 'commons',   name: 'Commons / Preserve',     shortName: 'Commons',   color: '#22c55e', fill: 'rgba(34, 197, 94, 0.22)',   border: '#4ade80', desc: 'No-build greenbelt preserving berry groves, riverbanks, footpaths & preferred quiet site for the Civic Cemetery.' }),
  5: Object.freeze({ id: 5, key: 'municipal', name: 'Municipal / Civic',      shortName: 'Municipal', color: '#607d9c', fill: 'rgba(96, 125, 156, 0.28)',  border: '#94b8d8', desc: 'Government & justice quarter for Town Hall, Town Jail, Stocks, Works Office, Tally House & Watchhouse.' })
});

// v2.8.12: Living Town Maturity — 20-piece walkable cosmetic ambient prop registry (indexed 0..20)
Sim.AMBIENT_CLUTTER_KEYS = Object.freeze([
  '',
  // 1..10: Residential Yard Pool
  'amb_clothesline',
  'amb_rain_barrel',
  'amb_chopping_block',
  'amb_stepping_stones',
  'amb_clay_pots',
  'amb_wash_tub',
  'amb_kitchen_garden',
  'amb_porch_stool',
  'amb_birdhouse_post',
  'amb_firewood_rack',
  // 11..15: Work-Yard & Waterfront Pool
  'amb_coiled_nets',
  'amb_moored_rowboat',
  'amb_coal_sacks',
  'amb_quench_trough',
  'amb_hay_bale',
  // 16..20: Civic & Roadside Pool
  'amb_ale_kegs',
  'amb_hitching_post',
  'amb_notice_post',
  'amb_milestone',
  'amb_wildflower_clump'
]);

// v2.9.2: Frontier Land Expansion (3x3 chunks over fixed 176x116 pre-generated grid)
Sim.CONFIG.FRONTIER = Object.freeze({
  PAD_X: 32,
  PAD_Y: 24,
  STARTER_W: 112,
  STARTER_H: 68,
  COSTS: Object.freeze([125, 225, 350, 500, 650, 800, 1000, 1200]),
  CHUNKS: Object.freeze([
    Object.freeze({ id: 'center', name: 'Illmanor Valley',       x0: 32,  y0: 24, w: 112, h: 68, kind: 'starter',  req: Object.freeze([]),                      biome: 'starter' }),
    Object.freeze({ id: 'north',  name: 'North Timberlands',     x0: 32,  y0: 0,  w: 112, h: 24, kind: 'cardinal', req: Object.freeze(['center']),              biome: 'hardwood' }),
    Object.freeze({ id: 'south',  name: 'South Meadowlands',     x0: 32,  y0: 92, w: 112, h: 24, kind: 'cardinal', req: Object.freeze(['center']),              biome: 'mixed' }),
    Object.freeze({ id: 'west',   name: 'West Quarry Crags',     x0: 0,   y0: 24, w: 32,  h: 68, kind: 'cardinal', req: Object.freeze(['center']),              biome: 'granite' }),
    Object.freeze({ id: 'east',   name: 'East Ironwood Wilds',   x0: 144, y0: 24, w: 32,  h: 68, kind: 'cardinal', req: Object.freeze(['center']),              biome: 'hardwood_granite' }),
    Object.freeze({ id: 'nw',     name: 'Northwest Highlands',   x0: 0,   y0: 0,  w: 32,  h: 24, kind: 'corner',   req: Object.freeze(['north', 'west']),       biome: 'granite' }),
    Object.freeze({ id: 'ne',     name: 'Northeast Timber Crags',x0: 144, y0: 0,  w: 32,  h: 24, kind: 'corner',   req: Object.freeze(['north', 'east']),       biome: 'hardwood' }),
    Object.freeze({ id: 'sw',     name: 'Southwest Quarry Flats',x0: 0,   y0: 92, w: 32,  h: 24, kind: 'corner',   req: Object.freeze(['south', 'west']),       biome: 'granite' }),
    Object.freeze({ id: 'se',     name: 'Southeast Deepwoods',   x0: 144, y0: 92, w: 32,  h: 24, kind: 'corner',   req: Object.freeze(['south', 'east']),       biome: 'hardwood_granite' })
  ])
});

// v2.9.2 / v2.9.3: Optional Civic Petitions (+15 to +30 Civic Marks) & Safety Valves
Sim.CONFIG.PETITION_EXPIRY_DAYS = 10;
Sim.CONFIG.CIVIC_PETITIONS = Object.freeze([
  Object.freeze({ id: 'zone_craft',          title: 'Designate Craft District', desc: 'Paint at least 12 Craft Zone tiles so Masons have room to stake workshops.', reward: 15, target: 12, category: 'zoning' }),
  Object.freeze({ id: 'lay_player_roads',    title: 'Connect the Valley',       desc: 'Lay 8 Road / Path tiles to speed foot traffic between homes, fields, and civic halls.', reward: 15, target: 8, category: 'infrastructure' }),
  Object.freeze({ id: 'clear_forest',        title: 'Clear Timberland',         desc: 'Mark trees for clearing (or wait for woodcutters) until 10 trees or ironwood are felled.', reward: 20, target: 10, category: 'growth' }),
  Object.freeze({ id: 'build_smokehouse',    title: 'Back a Smokehouse',        desc: 'Keep a Craft Zone open and Hardwood + Granite stocked so Masons raise another Smokehouse.', reward: 30, target: 1, category: 'growth', requiresTier2: true }),
  Object.freeze({ id: 'build_storehouse',    title: 'Back a Storehouse',        desc: 'Keep a Craft Zone open and Hardwood + Granite stocked so Masons raise another Storehouse.', reward: 30, target: 1, category: 'growth', requiresTier2: true }),
  Object.freeze({ id: 'decree_tavern_round', title: 'Host a Tavern Round',      desc: "Issue the 'Buy a Round at the Tavern' Town Decree to lift town spirits.", reward: 15, target: 1, category: 'stewardship' }),
  Object.freeze({ id: 'decree_plaza_bell',   title: 'Call a Plaza Gathering',   desc: "Issue the 'Ring the Plaza Bell' Town Decree to rally townsfolk to the square.", reward: 15, target: 1, category: 'stewardship' }),
  Object.freeze({ id: 'zero_starvation_5d',  title: 'Five Days of Plenty',      desc: 'Keep food accessible and fields running through 5 days with zero starvation deaths.', reward: 25, target: 5, category: 'drama' }),
  Object.freeze({ id: 'stocks_sentence',     title: 'Public Accountability',    desc: 'Keep your placed Stocks accessible so the Watch sentences a petty offender to them.', reward: 20, target: 1, category: 'drama' })
]);

// v2.9.2: One-Time Civic Milestones
Sim.CONFIG.CIVIC_MILESTONES = Object.freeze([
  Object.freeze({ id: 'survive_first_winter',  title: 'Survived First Winter',              reward: 30 }),
  Object.freeze({ id: 'pop_25',                title: 'Growing Hamlet (25 Citizens)',       reward: 20 }),
  Object.freeze({ id: 'pop_40',                title: 'Booming Township (40 Citizens)',     reward: 35 }),
  Object.freeze({ id: 'first_tier2_homestead', title: 'First Granite Homestead',            reward: 25 }),
  Object.freeze({ id: 'first_tribunal',        title: 'Law of the Valley (Trial Completed)',reward: 20 }),
  Object.freeze({ id: 'syndicate_dismantled',  title: 'Broken Underworld (Syndicate)',      reward: 30 })
]);

// v3.4.0: Shared zero-alloc helpers for Tiered Visual Material Stores & Bresenham Drag Roads
Sim.getVisualStoreFillTier = function getVisualStoreFillTier(used, cap) {
  if (!used || used <= 0) return 0;
  const c = (cap && cap > 0) ? cap : 1;
  const pct = used / c;
  if (pct <= 0.25) return 1;
  if (pct <= 0.70) return 2;
  return 3;
};

Sim.getBresenhamLineTiles = function getBresenhamLineTiles(x0, y0, x1, y1, out = null) {
  const pts = Array.isArray(out) ? out : [];
  pts.length = 0;
  let cx = x0 | 0;
  let cy = y0 | 0;
  const tx = x1 | 0;
  const ty = y1 | 0;
  const dx = Math.abs(tx - cx);
  const dy = -Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx + dy;
  let guard = 0;
  while (guard++ < 512) {
    pts.push({ x: cx, y: cy });
    if (cx === tx && cy === ty) break;
    const e2 = err * 2;
    if (e2 >= dy) { err += dy; cx += sx; }
    if (e2 <= dx) { err += dx; cy += sy; }
  }
  return pts;
};

// Orthogonal 1-tile-wide straight or L-shaped drag line helper (shared by Roads & Fences)
Sim.computeDragLineTiles = function computeDragLineTiles(startX, startY, endX, endY, primaryAxis = '', out = null) {
  const pts = Array.isArray(out) ? out : [];
  pts.length = 0;
  const sx = startX | 0;
  const sy = startY | 0;
  const ex = endX | 0;
  const ey = endY | 0;
  const stepX = ex >= sx ? 1 : -1;
  const stepY = ey >= sy ? 1 : -1;
  const maxSteps = 512;
  let count = 0;
  if (sx === ex && sy === ey) {
    pts.push({ x: sx, y: sy });
    return pts;
  }
  if (primaryAxis === 'y') {
    for (let y = sy; count < maxSteps; y += stepY) {
      pts.push({ x: sx, y });
      count++;
      if (y === ey) break;
    }
    if (sx !== ex) {
      for (let x = sx + stepX; count < maxSteps; x += stepX) {
        pts.push({ x, y: ey });
        count++;
        if (x === ex) break;
      }
    }
  } else {
    for (let x = sx; count < maxSteps; x += stepX) {
      pts.push({ x, y: sy });
      count++;
      if (x === ex) break;
    }
    if (sy !== ey) {
      for (let y = sy + stepY; count < maxSteps; y += stepY) {
        pts.push({ x: ex, y });
        count++;
        if (y === ey) break;
      }
    }
  }
  return pts;
};

// v2.9.6g: Structured "What's New" patch notes for Main Menu & HUD modal
Sim.PATCH_NOTES = Object.freeze([
  Object.freeze({
    version: 'v3.5.1',
    title: 'Ringleader Sector Lead, Sector Lead Visibility, Special Guest Anti-Scum & Day-120 Fixes',
    highlights: Object.freeze([
      'Ringleader Sector Lead & Council Visibility: Added Ringleader as the 4th milestone-gated Sector Lead (Culture / Entertainment) with dark top-hat + crimson coat trim sprite flourish, crimson Inspector pill, and a compact Sector Leads strip inside the Illmanor Council card showing Foreman, Quartermaster, Watch Capt, and Ringleader with clickable links.',
      'Special Guest Long-Run Scaling & Pity Bump: Scaled base Crossroads Special Guest arrival odds by village age (5% Year 1, 10% Year 2, 15% Year 3+) plus a +2.5% pity bump per consecutive guest-less wave (capped at 25%, resetting on arrival).',
      'Special Guest Anti-Scum Guardrails: Custom seeds disable Codex & 50/50 guest unlocks (with a subtle menu note); abandoning a run before Day 10 suppresses the Day 5 guest roll on the next save (resuming Day 12+); blind Codex guest unlocks now require explicit Valley Gate Admission plus 3 full days lived.',
      'Day-120 Log Bugfixes: Filtered water/unwalkable tiles out of exile & yield flee destinations, added a 45-tick commit window for berry stashing to end 9-tick ping-pongs, and tightened interior doorway clearance across Sim.isAnyDoorTile, solid indoor storage, Tavern props, and wing-annex shared doors.'
    ])
  }),
  Object.freeze({
    version: 'v3.5.0',
    title: 'Special Guests, Signature Abilities, Pet Companions, Cult Dark Smite & Secret Codex',
    highlights: Object.freeze([
      '50 Valley Gate Special Guests & Signature Abilities: Added a 50-guest registry (once per save, 6–8% Crossroads arrival chance) with solitary housing/marriage rules, lethal-to-incapacitated murder immunity ("The Anvil Kills All"), and a modular zero-overhead hook engine (src/npc_special_abilities.js) surfacing gold-bordered ability pills in the Inspector.',
      'Cash Etchem Pet Companion System: While Cash Etchem lives in the valley, villagers can tame roaming wildlife (1 per NPC, 8 village-wide) with zero-A* breadcrumb following, snap-back across walls/water, 6 elemental traits (Ember, Thundershock, Absorb, Water Gun, Quick Attack, Intimidate), friendly Plaza/Tavern spars, and mourning despawn.',
      'Cult "Dark Smite" Ritual: 4+ free cultists gathering at a night vigil with >= 75% negative trust against a non-cultist open a 120-tick Dark Judgment omen with Watch/Sleuth disruption fizzle (3d retry cooldown), crimson lightning VFX, lower-pitched thunder audio, paranoia spike, and 15–20d global cooldown.',
      'Persistent Codex Secret Archetypes: Added 3 localStorage-backed Secret Meta-Unlocks (Necromancer, Apothecary Botanist, Heretic Prophet) with locked silhouettes, cryptic hints, Chronicle toasts, and a new Secret Archetypes Codex tab.',
      'Firefighting Bucket-Haul Stall Guard: Active bucket hauls abort immediately whenever no active blaze remains or after 150 ticks with zero movement progress, plus diagonal riverbank fill support.'
    ])
  }),
  Object.freeze({
    version: 'v3.4.3',
    title: 'Syndicate Frontier Clamping, Winter Berry Loops, Frostward Tonic & Jail/Tavern Pathing',
    highlights: Object.freeze([
      'Syndicate Contraband Frontier Clamping: Added findSyndicateFenceBorderTile() so smuggling targets clamp strictly inside unlocked frontier bounds (never hardcoded x=2/x=173 when locked), with a 300-tick cooldown when no border tile is reachable.',
      'Winter Berry-Stash Suppression: Suppressed "Stashing berries in camp" during snow/cold retreats, hearth tending, or home-storage errands; warm indoor villagers may still stash carried berries into their own estate storage.',
      'Frostward Tonic Apothecary Fix: Villagers path to an adjacent walkable tile beside the Apothecary Shelf, immediately consume 1 Frostward Tonic on arrival within Chebyshev 1–2 (decrementing storedFrostTonics and applying the buff), and apply a 180-tick cooldown if empty or unreachable.',
      'Town Jail barPos Exclusion: Prisoners pacing in Town Jail strictly skip barPos and wall/bar tiles via findWalkableGaolCellTile(), removing bar-tile path blocks.',
      'Mead Hall Interior Pathing & Peacemaker Threshold: Filtered getTavernSeatSpots() to walkable interior floor tiles only, routed Tavernkeep fixture trips (Brewing Vat, Hearth) to adjacent walkable interior tiles, and raised the [Peacemaker] awakening requirement from 2 to 5 brawls/feuds.'
    ])
  }),
  Object.freeze({
    version: 'v3.4.2',
    title: 'Pathing, Frontier, Loop & Fire/Crime Stability Fixes',
    highlights: Object.freeze([
      'Residential Sprawl Cap & Leisure Cooldown: Capped non-exiled home staking to <= 75 tiles from the village core so estates stay within A* commute range, and added a 200-tick Mead Hall cooldown + home_hearth commitment when tavern pathing hits budget_exceeded.',
      'Frontier-Safe Civic Cemetery: consecrateCivicCemetery() and isFootprintClear() now strictly reject any footprint or 1-tile entry perimeter overlapping locked frontier chunks.',
      'LOOP_WARN Commit Locks: Fixed food-delivery self-blocking so "Bringing food to [NPC]" stays locked through delivery (breaking only on emergencies or completion/invalidity), and raised Gatherer berry/timber/stone commit windows to 75–80 ticks (with depot gather commitments).',
      'Firefighting & Fleeing goal_solid Fix: Added findFireStandTileNear() and findSafeFleeDestination() so Quench Flask/bucket firefighting and "Fleeing Fire!" / panic flee always target walkable non-burning, non-campfire tiles.',
      'Arson Detection & Curing Priority: Expanded Watchman arson sightlines and civic/Town Jail-yard arson case opening + Watchman suspicion alerts, lowered CURE_SURPLUS thresholds, added proactive curing berry fetches, and paused Provisioner foraging during raw-berry curing backlogs.'
    ])
  }),
  Object.freeze({
    version: 'v3.4.1',
    title: 'Compact Tabbed NPC Inspector, Docked Chronicle Splitter, Sector Lead Badges & Clean Caucus Copy',
    highlights: Object.freeze([
      'Compact Tabbed NPC Inspector: Reorganized the character inspector into a pinned header (60×60 portrait, ellipsis-safe name/clan/housing, Calling + Sector Lead badge, mood & current activity) plus 3 persistent sub-tabs — Overview (2-column vitals, compact hover/click trait pills, banners, status tags, collapsible Intent Provenance), Social & Journal (bonds ledger & scrollable Personal Life Journal), and Mind & Gear (trauma/DNA bars, stats, tool/armor, carry & hunting stats).',
      'Sector Lead Badges: Active sector managers now show a distinct colored pill badge (★ Foreman, ★ Quartermaster, or ★ Watch Captain) beside their base calling, clearing automatically if they lose the office.',
      'Docked Inspector / Chronicle Vertical Splitter: Added a draggable horizontal divider between the docked Inspector and World Chronicle with 120px min-height clamps, double-click reset (55%/45%), localStorage persistence (illmanor_sidebar_split), resize clamping, and auto-hide/full-height expansion whenever either panel is undocked.',
      'Clean Caucus Copy: Removed raw "(180t)" durations and internal reason codes (caucus_vote, remote_tally, sole_candidate, milestone_unlock) from Office Caucus Chronicle and Personal Life Journal entries.'
    ])
  }),
  Object.freeze({
    version: 'v3.4.0',
    title: 'Sector Managers, Office Caucuses, Municipal Offices, Visual Stores & Drag Roads',
    highlights: Object.freeze([
      'Sector Directive Engine & 3 Milestone-Gated Managers: Added Foreman (dedicated calling, unlocks at Town Hall or pop ≥ 20), Quartermaster (senior food lead, unlocks at ≥ 3 food workers), and Captain of the Watch (Town Jail + ≥ 2 Watchmen). Active directives (QUARRY_STONE, CHOP_TIMBER, MINE_ORE, FINISH_CIVIC, CURE_SURPLUS, HUNT_GAME, WINTER_STOCK, NIGHT_PATROL, PROTECT_CROPS, MAN_STOCKS) apply a 2.5× worker priority multiplier.',
      'Office Caucus Succession (Full Contingencies): Losing a sector manager opens a 180-tick Caucus with Municipal Office -> Town Hall -> Town Square venue fallback, hard timeout, zero-attendance remote tally, solo auto-promotion, zero-candidate clean cancellation, emergency danger skip, mid-caucus death runner-up handling, and deterministic tie-breakers.',
      '3 Municipal Offices: Masons now stake and build Works Office, Tally House, and Watchhouse inside the Municipal zone once each sector lead is active.',
      'Tiered Visual Material Stores: Depots, woodyards, stone yards, Storehouses, Grain Silos, and Mason\'s Yards now display 4 distinct fill tiers (Empty / Low 1–25% / Medium 26–70% / Full 71%+).',
      'Low-Pop Commonfolk Caravan & "Hearth & Kin" Decree: Added a 4–6 Commonfolk Valley Gate caravan when alivePop ≤ 18 (25–30 day cooldown, ~9%/day), plus the "Hearth & Kin" Baby Boom Council decree boosting courtship and birth rates.',
      'Bresenham Drag Roads: Click-and-drag Road / Path painting now interpolates smoothly between fast pointer moves without leaving gaps or spamming error toasts.'
    ])
  }),
  Object.freeze({
    version: 'v3.3.3',
    title: 'Frontier Ember Suppression & Undertaker Slab Handoff',
    highlights: Object.freeze([
      'Locked-Frontier Fire & Ember Suppression: Stray embers, drought wildfires, and fire-dispatch/Chronicle/Black Box alerts are now suppressed inside locked/unpurchased frontier chunks. If an active fire ever spreads across a border into purchased village territory, a single Chronicle & FIRE_ORIGIN alert fires on entry, and Watchman firefighting skips locked frontier flames.',
      'Successor Undertaker Handoff & Clearable Abandoned Slabs: When an Undertaker dies, is exiled, or loses the Gravetender calling, their Morgue Slab ownership and corpse claims are immediately released (never transferred to non-Gravetender heirs). Active or newly promoted Undertakers prioritize finishing unclaimed corpses left on abandoned slabs before taking new pickups or crafting a new slab.',
      'Clear Tool Support for Abandoned Empty Morgue Slabs: Players can now Clear abandoned, empty Autopsy Morgue Slabs (indoor slabs cleanly restore wood flooring and room integrity while salvaging +1 stone). Occupied slabs and active Undertakers\' slabs remain strictly protected.'
    ])
  }),
  Object.freeze({
    version: 'v3.3.2',
    title: 'Player-Placed Roads & Town Petition Overhaul',
    highlights: Object.freeze([
      'Player-Placed Roads (player_road / Packed Road): Added a free click-and-drag Road / Path paint tool in the Decor drawer (also makes Timber Fence click-and-drag paintable!). Player roads share the same A* cost discount (0.65), walking-speed bonus, and snow-drag immunity as Mason cobble roads, resist daily decay and dead-end pruning, connect cleanly to paths, bridges, doors, and gates, and are removable with Clear or Demolish.',
      'Petition Eligibility Sync & Auto-Retirement: Synced Town Petition checks with exact villager/Mason builder preconditions (so a 2nd Storehouse or Smokehouse petition never spawns below the 80% capacity gate, Stocks petitions require placed Stocks + an awake Watchman, and Tavern Round requires a built Tavern). Active petitions that become mechanically impossible now cleanly retire instead of stalling.',
      'Overseer Petition Voice & New Road Petition: Reworded Town Petitions to clearly distinguish indirect player guidance (zones, clear marks, decrees, roads, Stocks) from Mason-built workshops, and added the Connect the Valley (lay 8 Road / Path tiles) petition.'
    ])
  }),
  Object.freeze({
    version: 'v3.3.1',
    title: 'New Entertainment Prop Animations & Wildlife-Proof Timber Gate',
    highlights: Object.freeze([
      'Timed Canvas Animations for All v3.3.0 Props & Entertainers: Added live animations for Hnefatafl Boards (sliding pieces & thinking pips), Storyteller\'s Firepits (flickering flame, rising embers & speaker gesture pulse), Sparring Dummies (rocking sway, impact sparks & dust puffs synced to strikes), Quoits Pits (arcing ring toss & clink spark), Maypoles (orbiting multi-color ribbons & dancer bob), and Entertainers (4-ball juggling arcs, dance hops with ribbons & floating notes).',
      'New Placeable Decor — Timber Gate (wood_gate): Free hinged timber gate in the Decor drawer that snaps cleanly to adjacent Timber Fences (with an open-swing visual when villagers pass through). Villagers, Cultivators, Specialists, and Youths walk right through while deer and boars are strictly blocked — making fenced + gated crop plots 100% wildlife-proof.'
    ])
  }),
  Object.freeze({
    version: 'v3.3.0',
    title: 'Plaza Life, Entertainer Calling, Expanded Fun Props & Sandbox QoL',
    highlights: Object.freeze([
      'New Calling — Entertainer: Townsfolk with Festive, Silver-Tongued, or Gossip traits can rise as Entertainers (1 slot under 35 pop, 2 at 35+). Daytime performances busk, juggle, and dance in the Town Plaza (preferring Bard Stages, Maypoles, or Market Stalls); evenings, rain, and winter move indoors to the Mead Hall, boosting spectator Fun/Psyche and calming tavern brawl tension.',
      'Natural Villager-Built Plaza Growth: Idle Masons organically furnish the Town Plaza once core housing and Town Hall/Day 6 are reached — building a Stone Town Well (usable as a closer fire-bucket water source by Watchmen!), Town Notice Board (visited by Gossips, Inquisitors, & Sleuths), up to 2 Market Stalls (visited by Provisioners & Commonfolk), plus flagstone paving and benches.',
      'Uncapped & Expanded Entertainment Props: Removed placement caps across entertainment props (with a zero-alloc 10-nearest candidate perf guard in the NPC fun-prop scorer) and added 5 new props: Hnefatafl Board, Storyteller\'s Firepit, Sparring Dummy, Quoits Pit, and Maypole.',
      'Sandbox QoL & v3.2.0 Polish: Added inline Save Overwrite Confirmation showing the occupied slot summary, allowed the Clear tool to remove Berry Bushes (salvaging remaining berries), added tend_crop hysteresis to stop Cultivator furrow/road oscillation, and filtered frontier_locked targets out of Villager harvest/hauling pickers.'
    ])
  }),
  Object.freeze({
    version: 'v3.2.0',
    title: 'Crop-Raiding Wildlife, Fence Deterrence, Hunter Complaints & Poachers',
    highlights: Object.freeze([
      'Crop-Raiding Wildlife & Grazing Bias: Wild deer and boars now actively seek unfenced Golden Grain plots over Berry Bushes (which remain occasional low-priority snacks), trampling/grazing grain with a per-animal cooldown so fields are never stripped bare in seconds.',
      'Hard Fence & Gate Deterrence: Wildlife pathfinding and spawn checks now treat Timber Fences, doors/gates, walls, arena posts, and paddocks as impassable barriers (including diagonal corner-cut prevention). Enclosed grain plots stay untouched and wildlife cleanly falls back to wild wandering with zero TASK_BLOCKED spam.',
      'Villager-to-Hunter Complaints & Priority Hunting: Villagers (with wider awareness for Cultivators and Grove Tenders) spot active crop raids or recently grazed plots and seek an awake Hunter to lodge a complaint. Hunters prioritize bounty animals (even near estate lots) or patrol raided fields; unanswered complaints trigger a trust dip toward town Hunters.',
      'Active Witness-Aware Poacher Loop: Upgraded [Poacher] villagers to sneak out under night/low-witness windows to poach wild game or raid wicker fish traps without Hunter authorization. Being spotted by a Hunter, Watchman, Sleuth, or owner triggers confrontation/crime reports, Watch dispatch, and trust drops.'
    ])
  }),
  Object.freeze({
    version: 'v3.1.2',
    title: 'Civic Priority, Stone Supply Buff, Zoning Overlay Toggle & Turf View Perf',
    highlights: Object.freeze([
      'Civic Priority & No Stale Re-Staking: Masons and Villager haulers now prioritize active civic builds (Town Hall, Town Jail, Mead Hall, Boarding Hall) strictly ahead of optional private wing annexes. Validly staked Town Halls and Mead Halls no longer expire or re-stake on idle/unreachable timeouts.',
      'Stone/Timber Supply Buff & Berry Over-Foraging Cap: Expanded the hauling/quarrying labor pool to all unspecialized adults with calling === Villager (including graduated Main Cast), buffed Villager carry capacity (+2), wood chop yield (3), and stone quarry yield (2, faster cooldown for Villagers & Masons), and throttled routine berry foraging once rawStored berries exceed 120 so Villagers pivot directly to stone and timber.',
      'Zoning Overlay Toggle Fix: Decoupled district zone overlay rendering from the Zoning bar open state so App.showZoneOverlay is the single source of truth; opening Zoning auto-enables it once, while clicking Overlay (or pressing Z) toggles it cleanly on/off even with the Zoning bar open.',
      'Turf View Zoom-In FPS Fix: Baked static estate lot fills, perimeter borders, and public right-of-way road frames into a cached offscreen canvas (_turfCacheCanvas, invalidated only on estate/road revision changes), removed a stray per-tile ctx.stroke() on contested tiles, blitted only the visible camera sub-rect, and viewport-culled civic boxes, cairn rings, feud links, owner labels, and selection highlights.'
    ])
  }),
  Object.freeze({
    version: 'v3.1.1',
    title: 'Playtester UI & Undertaker Bugfixes (Reset Windows, Docking, Roster Scroll, Speech & Slab Loop)',
    highlights: Object.freeze([
      'Reset Windows & Persistent Viewport Clamping: Added persistent panel layout (localStorage), automatic load/resize clamping so windows can never slip off-screen, Reset UI / Reset Windows buttons (Topbar, Quick Controls, and Main Menu Settings), and the Shift+R hotkey.',
      'Menu & Inspector Docking Fixes: Added Dock button and resize handle on the floating Inspector panel, capped floating/dragging z-index below the Main Menu and modals, hid floated panels on the Main Menu, and cancelled stuck drag/resize states on Escape, window blur, and menu transitions.',
      'Roster Scroll Fix: Made #inspector-content, .roster-view, and .stats-view independent scroll containers with pinned sidebar tabs and overscroll-behavior: contain, preserved Roster scrollTop across live 20-frame re-renders, and restricted canvas wheel zoom strictly to events directly on #sim-canvas.',
      'Speech Bubble Sanitizer & Undertaker No-Slab Fix: Added Sim.sanitizeSpeechText() across NPC.say(), drawBubbles(), and merchant speech (blocking raw keys, arrays, JSON blobs, [object ...], and overlong text) with shorter forensic autopsy bubbles. Added _morgueSlabRetryUntil cooldown and clean field-exam/direct-burial fallback when no Autopsy Morgue Slab exists.'
    ])
  }),
  Object.freeze({
    version: 'v3.1.0',
    title: 'Trait Overhaul (Active Hooks, Friction/Affinity Matrix, Witness-Aware Crime & Dynamic Evolution)',
    highlights: Object.freeze([
      'Active Trait Hooks Across Labor & Leisure: Workaholic, Slothful, Night Owl, Fleet-Footed, and Salvager now drive Commonfolk shifts, rest breaks, haul cadence, and salvage priority. Recluses avoid crowded taverns (2+ patrons) and lively/crowded fun props. Any adult Peacemaker can mediate neighbor feuds and breaks up brawls from a wider radius.',
      'Trait Friction & Affinity Matrix: Added data-driven compatibility tables (Workaholic vs. Slothful, Ascetic vs. Glutton/Hoarder, Peacemaker vs. Brawler/Bloodthirsty, Loyal vs. Covetous, Zealot vs. Doomsayer; Festive+Festive, Green Thumb+Caretaker, Inquisitor+Loyal, Pathfinder+Salvager) driving throttled mutual trust drift, social friction barks, council voting, and clan alignment.',
      'Witness-Aware Dark Traits & Inquisitor Deterrence: Unified zero-alloc crime witness risk scanner across Covetous pilfering, Pyromaniac arson, Bloodthirsty hunting, and premeditated murder. Guards deter crime cleanly with cooldown deferral, and Inquisitor Guards deter from +4 tiles wider range.',
      'Expanded Dynamic Trait Evolution (4-Trait Cap): Added emergent TRAIT_AWAKEN triggers for winter cold survival (Frostborn/Hoarder), fire & home-fire survival (rare Pyromaniac, else Stoic/Caretaker), repeated brawl wins (Brawler), and repeated brawl breakups/feud mediations (Peacemaker), capped cleanly at Sim.MAX_TRAITS = 4.'
    ])
  }),
  Object.freeze({
    version: 'v3.0.1',
    title: 'Labor & Pathing Stabilization (Stone Supply, Frontier Filtering, Case-Tagged Blood & Yield Guards)',
    highlights: Object.freeze([
      'Stone-Supply Tuning & Starter Shelters: Boosted Commonfolk stone quarrying/hauling above routine berry foraging whenever stone blueprints exist or depot stone runs low, added a 55-tick gather commitment lock to stop mid-trip ping-ponging, and sped up Days 1-3 starter wood shelter building.',
      'Frontier Filtering & Adjacent Solid Pathing: Excluded locked Frontier tiles from resource/hearth/burial-plot/flee-hazard/exile-retreat target pickers, and switched water-bucket, fire-quenching, and hearth-shelter pathing to adjacent walkable tiles to eliminate goal_solid failures.',
      'Boarding Hall Door & Stair Walkability: Guaranteed shared Boarding Hall doors allow residents, boarders, and non-exiled adult visitors, marked loft stairs explicitly passable in A*, and prevented stairs from spawning directly inside the doorway tile.',
      'Case-Tagged Blood Evidence & Yielding/Fleeing Guards: Stamped bloodied_cloak and washed_blood_cuffs with caseId/victimId so blood from Murder B cannot wrongfully anchor Murder A, and stopped non-Bloodthirsty/non-vendetta skirmishers from striking yielding or fleeing targets.'
    ])
  }),
  Object.freeze({
    version: 'v3.0.0',
    title: 'Commonfolk Labor Pool, Mason-Only Construction & Exile-Shelter Fix',
    highlights: Object.freeze([
      'Commonfolk On-Demand Labor & Hauling Pool: Unspecialized Commonfolk Villagers now actively prioritize survival first, then haul timber/stone to active residential & civic construction sites, supply ore/wood to the Smithy, move cured food from Drying Racks to Granaries/Silos/Storehouses, clear debris/abandoned ruins, pave cobble roads, and replenish low depots. Only Festive Commonfolk decorate.',
      'Strict Mason-Only Construction Pipeline: Decoupled blueprint commissioning from building. Non-Masons stake homes, annexes, repairs, and civic sites onto world.constructionJobs; only Masons lay walls, hang doors, and flag floors (consuming staged deliveries first). Auto-promotes an eligible Commonfolk/Villager to Mason when Mason count drops to 0 with active blueprints, and logs missing-material/blocked builds to the Blockers feed.',
      'Exile-Shelter Duration & Cooldown Fix: Capped civilian "Sheltering indoors—exile spotted!" alerts at 90 ticks with a 260-tick cooldown and cleared immediately when hunger/warmth dip or the exile leaves range. Added bounded 2-day temporary outcast camps with a 1-day rebuild cooldown and strict >=22-tile town-boundary exclusion.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.6h',
    title: 'Stocks Routing, Smokehouse Trigger, Autopsy Weapon Fix & Rain Hysteresis',
    highlights: Object.freeze([
      'Stocks Routing Fix: Minor offenses (Drunk & Disorderly, etc.) now route cleanly to placed Stocks props instead of being swallowed by Town Jail overnight, add playerProps fallback lookup with no distance cap, widen safe hours to 07:30-20:30, and keep Stocks active for first-time offenses even under Iron Law.',
      'Smokehouse Trigger & Priority: Decoupled the village\'s first Smokehouse from live rawMeat spikes (triggering on Day >= 5, hunts >= 3, cured >= 8, rotted >= 15, or fish catches >= 4), prioritized it inside Provisioner duties with a timber+stone fallback if Tier 2 stock is scarce, and added compact unzoned site fallback.',
      'Autopsy Weapon Class Fix: Unified autopsy_clue and coroner_report via Sim.resolveAutopsyWeaponClass() and Sim.doesToolMatchAutopsyWound() so iron_axe (iron_cleave) and iron_blade murders never log as blunt_force.',
      'Rain-Shelter Hysteresis & Grain Utilization: Added _rainShelterUntil lock so social visits cannot pull sheltered villagers back into rain, stopped Cultivator deposits from privatizing communal Grain Silos/Storehouses, enabled Commonfolk grain access during shortages, and let Provisioners bake surplus grain into travel rations.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.6g',
    title: 'Craft-Zone Grain Silo Facility, 80% Expansion Gate & Indoor Granary Cap',
    highlights: Object.freeze([
      'Craft-Only Bulk Grain Silo: Added a 3x3 timber-and-stone Grain Silo facility (240 cap, 0.12x spoilage, built with wood & stone) restricted strictly to painted Craft zones, with cylindrical silo rendering and a live fill gauge.',
      '80% Fill Gate for Bulk Facilities: Added world.canBuildNextFacility() so subsequent Grain Silos, Storehouses, and Smokehouses only unlock once existing facilities reach >= 80% capacity.',
      'Indoor Granary Spam Fix: Removed the indoor-home shortcut in tryBuildStorageStructure() so communal storage never spawns inside houses, and unified the per-estate indoor WOOD_CRATE + STONE_GRANARY cap at <= 2 (skipping if any empty indoor store exists).'
    ])
  }),
  Object.freeze({
    version: 'v2.9.6f',
    title: 'Warmth Hysteresis, Snow-Shelter Hunger Override, Trial Deduplication & Crate-Haul Lock',
    highlights: Object.freeze([
      'Warmth & Mead Hall Hysteresis: Added warmingUpIndoors lock (latches <= 25, holds until warmth >= 65 unless critical hunger/danger) so freezing Undertakers and villagers finish warming up before heading back outside, plus an 80-tick Mead Hall vs. home hearth evening commitment lock.',
      'Snow-Shelter Hunger Override: Critical hunger (< 15) strictly overrides "Sheltering indoors from snow" for both adults and children so starving villagers can fetch and eat stored food during blizzards.',
      'Theft Trial Deduplication & Nightshade Fix: Added hasPendingArrestOrWarrant() + 600-tick cooldown to evaluateTheftTribunals() so repeat thieves cannot be re-tried while a warrant/escort is active, and linked nightshade_residue forensic anchors strictly to actual victim dosing (never unused vials or Alchemist brewing).',
      'Wood Depot Pickup Lock: Added stepCommittedMaterialPickup() and withdraw-first ordering in tryBuildStorageStructure() so villagers complete their wood pickup before building Wood Crates without doorway oscillation.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.6e',
    title: 'Hotfix — BFS Unreachable Cache, Burial Lock Release & Craft-Zone Fix',
    highlights: Object.freeze([
      'Eliminated 4.9s BFS Thrashing: Added a zero-alloc 8-slot negative path cache (invalidated immediately on terrain/Frontier changes via world._pathRev), collapsed moveAdjacentTo() into a single multi-goal BFS pass, and capped BFS node expansions for fast bailouts.',
      'Burial Lock Release: Undertakers immediately release burialTaskLock and apply a 240-tick cooldown when a corpse, cairn, morgue slab, or burial plot is unreachable or inside a locked Frontier chunk.',
      'Craft-Zone Placement Fix: Fixed an early return on locked Frontier tile (1,1) inside tryBuildStorageStructure() that blocked drying racks & granaries from building in painted Craft zones, added compact Craft-zone fallback spacing + center pre-filtering to planIndustrialWorkshopSite(), and reset Blacksmith retry cooldown when zoning changes.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.6d',
    title: 'Perf Hotfix — Zone Spread Cache & Canvas Readback Warning',
    highlights: Object.freeze([
      'Eliminated 10x Lag Spike: Replaced per-candidate full grid scans inside scoreZoneSpreadBonus() with a cached flat typed-array building-box list and squared distance math, clamped/strided planIndustrialWorkshopSite() to unlocked bounds, and added 180-tick retry cooldowns plus cached build sites in stepBlacksmithDuty() and tryBuildIndustrialWorkshop().',
      'Canvas Readback Fix: Enabled { willReadFrequently: true } on the reusable offscreen Chronicle Stage sprite buffers so applySilhouetteOutline() no longer triggers browser getImageData warnings.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.6c',
    title: 'Guaranteed Starting Resources & Civic Site Protection',
    highlights: Object.freeze([
      'Starting-Quadrant Resource Guarantee: Map generation now audits unlocked starting bounds after Frontier locking and connectivity finalize, deterministically stamping organic clusters if needed to guarantee >= 16 accessible stone nodes plus healthy timber and berry minimums.',
      'Civic Site Protection & Cooldowns: Active Town Hall, Town Jail, Mead Hall, and Boarding Hall sites are shielded from abandoned salvage and Clear-zone marks, deduplicate multi-builder stall timers so projects waiting on materials never expire prematurely, and apply a 10-day coordinate cooldown when a site truly fails or expires.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.6b',
    title: 'Gravetender Cemetery Gate & Burial Target Lock',
    highlights: Object.freeze([
      'Cemetery Gate: Gravetenders and mourners now verify a consecrated Civic Cemetery exists before hauling remains to it, falling back cleanly to homestead graves, outskirts, or wayside cairns instead of looping.',
      'Strict Burial Priority & Target Lock: Fresh-corpse burials now take strict priority over wayside cairn re-interment. An active burialTaskLock keeps Gravetenders committed until interment (releasing on completion, target loss, or critical hunger/warmth/combat interrupts).'
    ])
  }),
  Object.freeze({
    version: 'v2.9.6a',
    title: 'Housing Interior Layout Hotfix',
    highlights: Object.freeze([
      'Balanced Four-Wall Furniture & Hearth Clearance: Beds, hearths, crates, and desks now spread across all four walls with strict Chebyshev >= 2 clearance between hearths and beds (in both placement directions).',
      'Wall-Locked Bed Orientation & Clean Rugs: Beds orient headboards flush against their anchor wall (N/S vertical, E/W horizontal, matching paired beds with a 1-tile gap when space allows), and bedroom/manor rugs use clean centered 2x2, 3x2, or 2x3 rectangles with a 1-tile wall border.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.6',
    title: 'Stabilization Batch 2 — Zone Spread, Interiors & Cleanup',
    highlights: Object.freeze([
      'Zone Spread Scoring: Added balanced spacing + deterministic spatial tie-breaking across residential, Craft, Municipal, Tavern, and Boarding Hall site-finders so buildings spread cleanly across painted zones instead of cramming into one corner.',
      'Cleaner Interiors & Decor Spacing: Interior placement now preserves 1-tile walkable corridor lanes, favors wall-hugging spots with hearth clearance, distributes furniture across multi-room estates, and enforces >= 4-tile spacing between seasonal/village decorations (player-placed decor remains freely pairable).',
      'Abandoned Cleanup, Dead-End Road Pruning & Grass Regrowth: Boosted priority for clearing incomplete/abandoned foundations, added automatic dead-end road stub pruning after demolition/salvage, and enabled natural grass regrowth on bare cleared plots in non-Winter weather.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.5',
    title: 'Stabilization Batch 1 — Caps, Frontier & Bark Fixes',
    highlights: Object.freeze([
      'Frontier & Ownership Fixes: Home planning now validates full footprint + clearance margins against unlocked Frontier chunks, and bed/fish-trap ownership clears cleanly when an NPC dies or is exiled.',
      'Strict Workstation, Crate & Campfire Caps: Unique specialist stations (Case/Seed/Forge/Alchemy Ledgers, Bloomery, Anvil, Alembic, Morgue Slab) are capped at 1 town-wide with automatic reclamation; wood crates cap at 2–3 per estate (skipping duplicates when empty crates exist); outdoor campfires cap at 2 per 10x10 area and Craft zone.',
      'Forensic Bark Deduplication & Wildlife Steering: Crime/arson/wound/accusation discovery barks now use per-case and global cooldowns so the village never parrots one line in unison. Wildlife smoothly steers inward from Frontier edges/corners.',
      'Frontier Land Pricing: Chunk purchase prices scaled up (125 -> 225 -> 350 -> 500...) to pace expansion with town progression.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.4',
    title: 'Exile Deadlock, Jail Alibis & Winter Rations',
    highlights: Object.freeze([
      'Exile / Shelter Deadlock Fix: Nocturnal raiding exiles abort at dawn or after 140 stalled ticks and exit cleanly via unlocked Frontier borders. Armed Guards/defenders never hide indoors, and critical hunger (< 15) overrides shelter locks.',
      'Jail Alibis & Forensic Proof Precedence: Villagers locked in Town Jail when a murder/arson occurs hold an airtight alibi across suspicions, rumors, and trials. Sleuth forensic anchors strictly override panic/rumor accusations, and unreformed exiles cleanly drop former titles to Drifter.',
      'Fire Clearance & Ember Cooldown: Outdoor campfires require at least 2-tile clearance from wooden walls and doors, and extinguished doors/walls gain a 660-tick ember-ignition cooldown (adjacent unsafe campfires are snuffed on bucket douse).',
      'Winter Rations & Curing Backlog: Hungry Main Cast villagers eat raw berries when dried rations run out (especially in Winter), and high raw food surpluses (> 100) scale up curing speed, batch size, and adult rack loading.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.3',
    title: 'Specialist Succession & Petition Safety Valves',
    highlights: Object.freeze([
      'Guaranteed Specialist Succession: Once a Blacksmith establishes a Smithy (or an Alchemist establishes a Formulary Desk), the town remembers the institution. If the specialist dies or is disgraced, an apprentice or top eligible adult claims the vacant station within 1–2 days.',
      'Persistent Tier 2 Tools: Forged iron axes and blades carried by fallen villagers return to the nearest Armory Rack so Hardwood and Granite harvesting never stalls during handovers.',
      'Civic Petition Safety Valves: Tier 2 Industrial petitions (Smokehouse, Storehouse) wait until Blacksmith/Hardwood/Granite prerequisites are met, a labeled Dismiss button drops unwanted petitions with zero penalty, and uncompleted petitions auto-expire after 10 days.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.2',
    title: 'Frontier Land Expansion & Civic Petitions',
    highlights: Object.freeze([
      'Frontier Land Expansion: The valley now sits inside a pre-generated 3x3 Frontier grid (176x116) with 4 cardinal and 4 corner unlockable chunks rich in Hardwood groves and Granite outcrops.',
      'Dynamic Camera & Crisp Locked Zoom: Zoom stays locked at 1:1 pixel crispness while WASD / Arrow keys and right/middle-drag pan smoothly across unlocked land.',
      'Civic Petitions & Milestones: Complete optional Town Petitions (+15 to +30 Marks) and earn one-time Milestone bursts with zero penalty for dismissing.',
      'Payout Visibility: Floating +X Marks popups over Town Hall / events plus a 3-line HUD hover breakdown (Passive Prosperity, Completed Petitions, Civic Milestones).'
    ])
  }),
  Object.freeze({
    version: 'v2.9.1',
    title: 'Estate Renovations, Solid Fences, Parks & Patch Notes',
    highlights: Object.freeze([
      'Estate Renovations: Homeowners with coin, Hardwood & Granite can upgrade homes into Tier 2 Granite & Hardwood Homesteads (stone chimney, warmth & daily comfort buffs) and Tier 3 Gilded Manors (slate cornice, gilded trim, rugs, porch lanterns & wealth-envy / burglary drama).',
      'Solid Fences & Park Life: Timber Fences now block movement to shape walkways and courtyards, while benches, lamps, and flowerbeds stay walkable. Off-duty villagers sit on benches to rest & chat with neighbors, and admire fountains, statues & flowerbeds.',
      'Jail-Desk Fix: Workstations and desks (Seed Ledger, Case Ledger, Alchemy, Forge) strictly exclude jail and custody cell rooms.',
      'Chronicle Stage & Clear Fixes: Fixed backwards axe blades in stage animations, allowed clearing orphaned Boarding Loft Stairs, improved far-right ruin cluster sweeps, and fixed tavern rot/breach recovery & duplicate wing annexes.'
    ])
  }),
  Object.freeze({
    version: 'v2.9.0',
    title: 'The Industrial Quarter & Draggable Windows',
    highlights: Object.freeze([
      'Tier 2 Industrial Workshops: Smokehouse (3x faster weatherproof curing, retires rack spam), Storehouse (220 cap, low spoilage), Granite Foundry, and Mason\'s Yard built from Hardwood & Granite with cobble aprons.',
      'Draggable Windows: Slide modals, Gate Arrivals, Inspector, Chronicle, Replay Stage, Tips, and Settings windows anywhere inside the viewport with automatic resize clamping.'
    ])
  }),
  Object.freeze({
    version: 'v2.8.18',
    title: 'Divine Smite, Map Pokes & Town Decrees',
    highlights: Object.freeze([
      'Divine Smite: Rare 15-day lightning strike (non-murder) with scorch marks, witness reactions, rival schadenfreude, and Chronicle Stage replay.',
      'Tactile Interactions: Toss coins, throw tomatoes at villagers in the stocks, stoke hearths, and shake berry bushes.',
      'Town Decrees: Independent 4-day levers to buy a round at the Tavern, ring the Plaza Bell, or surge Guard patrols.'
    ])
  }),
  Object.freeze({
    version: 'v2.8.17',
    title: 'Free Decor, Park Protection & Civic Disgrace',
    highlights: Object.freeze([
      'Cosmetic decor props are now free with unlimited count, and building footprints never bulldoze player-placed parks.',
      'Drying racks respect a town-wide cap and 2-tile spacing, and Clear-zone Xs automatically prune ineligible tiles.',
      'Repeat-offender officials sent to the stocks twice are stripped of their post and disqualified for 12 days.'
    ])
  }),
  Object.freeze({
    version: 'v2.8.16',
    title: 'Crime Fixes & AI Priority Polish',
    highlights: Object.freeze([
      'Killing a Syndicate Kingpin dismantles the syndicate cleanly, dead NPCs never draw warrants, and Omerta rumors no longer self-shield.',
      'Forensic proof strictly matches the accused on trial, hearth building beats dice tables, and Alchemists prioritize installing their Formulary Desk.'
    ])
  })
]);

Sim.parseBuildVersion = function parseBuildVersion(verStr) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)([a-z]?)$/i.exec(String(verStr || '').trim());
  if (!m) return null;
  const patchLetter = m[4] ? (m[4].toLowerCase().charCodeAt(0) - 96) : 0;
  return [Number(m[1]), Number(m[2]), Number(m[3]), patchLetter];
};

Sim.shouldAutoShowPatchNotes = function shouldAutoShowPatchNotes(currentVer, lastSeenVer) {
  const cur = String(currentVer || '').trim();
  if (!cur) return false;
  const last = String(lastSeenVer || '').trim();
  if (!last) return true;
  if (cur === last) return false;
  const a = Sim.parseBuildVersion(cur);
  const b = Sim.parseBuildVersion(last);
  if (!a || !b) return cur !== last;
  for (let i = 0; i < 4; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
};

Sim.isCivicEstate = function isCivicEstate(est) {
  return Boolean(est && (est.isGaol || est.isMootHall || est.isTavern || est.isBoardingHall || est.isGuildhall));
};