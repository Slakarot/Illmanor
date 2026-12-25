

### **1. Current Eureka Emergence (`✦ Cultivator` & `✦ Sleuth`) & How `Mason -> ✦ Blacksmith` Slots In**

- **Evaluation Loop (`[npc.js#L856-L919](file:///c:/Users/justi/OneDrive/Desktop/emergent-sim/src/npc.js#L856-L919)`):**
    - Runs once per in-game day per living, free, non-exiled, non-Genius villager (`world.day > 1`, guarded by `this._lastEvalEurekaDay === world.day`).
    - **No global cross-discipline Eureka cap**—each discipline has its own independent saturation helper in world.js#L9860-L9930 (`getCultivatorSaturation`, `getSleuthSaturation`) and its own wild cooldown (`world._lastWildEurekaDay`, `world._lastSleuthEurekaDay`).
    - **`✦ Cultivator` (cap: `2` living):**
        - _Apprentice path:_ `gen >= 2`, `Adult`, `cultivatorLessons >= 3.0` (bypasses cooldown).
        - _Wild path:_ `20`-day global cooldown (`_lastWildEurekaDay`), `0.10x` scarcity multiplier if `>= 1` living Cultivator or unclaimed `SEED_LEDGER` exists. Triggers for `gen >= 2 && ageDays >= 10.5` (`0.022 + nutrition*0.032 + mentorship*0.028`, boosted by `[green_thumb]`/`[smokemaster]` `+0.026` and `Grove Tender`/`Provisioner` `+0.020`), **OR** `gen === 1 && world.day >= 14 && Adult` (`Grove Tender`/`Provisioner` after `>= 1` survived winter or `day >= 21` with `spoilAwareness + coldFear >= 0.45`, base `0.036`).
    - **`✦ Sleuth` (cap: `1` living):**
        - _Apprentice path:_ `gen >= 2`, `Adult`, `sleuthLessons >= 3.0`.
        - _Wild path:_ `16`-day cooldown (`_lastSleuthEurekaDay`), strictly `gen >= 2`, `Adult`, `Gravetender` or `Watchman`, `0.25x` mult if unclaimed `CASE_LEDGER` exists. Base `0.024 + nutrition*0.028 + mentorship*0.028`, boosted by `[inquisitor]`/`[paranoid]`/`[stoic]`/`[cold_blooded]` (`+0.025`) and `murders > 0 || totalDeaths >= 2` (`+0.020`).
    - **Born-Corrupt Determination (`[npc.js#L690-L699](file:///c:/Users/justi/OneDrive/Desktop/emergent-sim/src/npc.js#L690-L699)`):**
        - There is **no separate corrupt roll**—corruption is emergent from `this.bornTraits`! `isBornCorruptGenius()` returns `true` if the NPC was born with `covetous`, `cold_blooded`, `hoarder`, or any `category === 'dark'` trait (`bloodthirsty`, `pyromaniac`, `poacher`, `vengeful`, `homewrecker`, `zealot`).
        - In `awakenGenius()` (npc.js#L783-L812), non-born-corrupt Geniuses automatically sublimate reactive `[vengeful]` → `[stoic]` and lock their calling (`callingLocked = true`).
    - **How `Mason -> ✦ Blacksmith` Slots In Cleanly:**
        - Add an independent **`getBlacksmithSaturation(roster)`** in `world.js` (cap: **`1` living** `✦ Blacksmith`, checking unclaimed `T.FORGE_LEDGER` / `T.ANVIL` / `T.BLOOMERY` so it never collides with Cultivator or Sleuth caps).
        - **Emergent Physics Trigger (Rule #1, zero fake tech unlocks):** Eligible `Adult` `Mason`s (or `gen >= 2` apprentices with `blacksmithLessons >= 3.0`, plus a `gen === 1` post-stonework path once `world.day >= 12` / `stoneManors >= 1` or stone quarrying / hearth heat experience exists—e.g., living in or having built stone walls/hearths and carrying/quarrying near `T.IRON_ORE` veins!). Traits `[master_mason]`, `[workaholic]`, `[bridgewright]`, `[iron_hide]`, `[smokemaster]` boost awakening odds; `awakenGenius('Blacksmith')` locks `calling = 'Mason'`.
        - **Integration checklist in `npc.js`:** Add `'Blacksmith'` to `isEurekaChoreExempt()` (npc.js#L1100), Step `3g` dispatch (npc.js#L2844-L2860), Step `6b` fallback (npc.js#L3121), and `shouldDeferLedgerFallbackIn3g()` (npc.js#L746) so Born-Corrupt Blacksmiths still execute black-market/sabotage schemes!

---

### **2. Current Tools, Combat Damage/Defense Math & Structure Material Tiers**

- **Tools (`[config.js#L33-L37](file:///c:/Users/justi/OneDrive/Desktop/emergent-sim/src/config.js#L33-L37)` & `[npc_survival.js#L1007-L1060](file:///c:/Users/justi/OneDrive/Desktop/emergent-sim/src/npc_survival.js#L1007-L1060)`):**
    - Currently only 3 entries in `Sim.CONFIG.TOOLS`:
        - `none`: `{ dmg: 6, chopCd: 4, quarryCd: 7 }`
        - `wood_club`: `{ dmg: 11, chopCd: 4, quarryCd: 7 }` (`2 wood`)
        - `stone_axe`: `{ dmg: 18, chopCd: 2, quarryCd: 4 }` (`1 wood + 2 stone`)
    - Note two hardcoded spots to update when adding Tier-2 tools (`iron_axe`, `iron_blade`, `brittle_blade`):
        1. `tryCraftTool()` (npc_survival.js#L1016) checks `this.tool !== 'stone_axe'` — must switch to a numeric `tier` / `rank` comparison so iron-armed villagers never downgrade back to a `stone_axe`!
        2. `executeSecretMurder()` (npc_crime.js#L1914) hardcodes `toolRank = { none: 0, wood_club: 1, stone_axe: 2 }` and `woundType = killerWeapon === 'stone_axe' ? 'slash' : 'blunt'` — move `rank` & `woundType` (`'slash'`/`'blunt'`/`'iron_blade'`) straight onto `Sim.CONFIG.TOOLS[id]`! (That also feeds directly into the `v1.6.2` Coroner's Report & melting murder weapons!)
- **Combat Damage & Defense Math (`[npc_crime.js#L1697-L1774](file:///c:/Users/justi/OneDrive/Desktop/emergent-sim/src/npc_crime.js#L1697-L1774)`):**
    - Currently **zero armor/defense mitigation exists**! Damage is simply: `let dmg = Math.round(toolDef.dmg * (this.hasTrait('brawler') ? 1.25 : 1.0));` applied directly to `enemy.hp` (`maxHp` is `140` with `[iron_hide]`, else `100`). Tavern brawls force `TOOLS.none` and clamp `enemy.hp >= 12`.
    - **Clean Armor Extension (zero bloat):** Add a single scalar `npc.armor = 'none' | 'leather_jerkin' | 'iron_mail'` (with optional `npc.armorSabotaged = false` & `npc.toolSabotaged = false` for Born-Corrupt Blacksmith brittle gear!) and a tiny `Sim.CONFIG.ARMOR` lookup (`dmgMult`: `1.0` / `0.78` / `0.58`, cold-warmth bonus for `curedLeather`). Inside `stepCombat`:
        - Apply `dmg = Math.max(2, Math.round(dmg * armorDef.dmgMult))` (ignoring armor or halving protection if `enemy.armorSabotaged` cracks mid-fight!).
        - If `this.toolSabotaged` triggers on a hit, snap the weapon (`this.tool = 'none'`, bark `"My iron blade shattered—shoddy forgework!!"`), giving Watchmen concrete physical evidence of Blacksmith sabotage!
        - `curedLeather` is already tracked in `npc.inventory.curedLeather` (npc.js#L382) and `tile.storage.curedLeather` (world.js#L1149)—combining `curedLeather` (from `✦ Cultivator` paddocks) + `ironIngot` (from `✦ Blacksmith` bloomery) cleanly links the Cultivator → Blacksmith triangle!
- **Structure Material & Wall Tiers (`[config.js#L46-L65](file:///c:/Users/justi/OneDrive/Desktop/emergent-sim/src/config.js#L46-L65)`, `[main.js#L85-L95](file:///c:/Users/justi/OneDrive/Desktop/emergent-sim/src/main.js#L85-L95)`, `[renderer.js#L548-L607](file:///c:/Users/justi/OneDrive/Desktop/emergent-sim/src/renderer.js#L548-L607)`):**
    - Walls currently have only 3 tile types: `WOOD_WALL` (`maxIntegrity: 100`, flammable), `STONE_WALL` (`maxIntegrity: 300`, fireproof), and `IRON_BAR_WALL` (`380`). Doors: `WOOD_DOOR` (`110`, flammable) and `CELL_DOOR` (`340`). Floors: `WOOD_FLOOR` (`150`) and `STONE_FLOOR` (`320`).
    - `renderer.js` draws walls via 16-mask auto-tiling from pre-baked `atlasCanvas` rows (`ATLAS_ROW.STONE_WALL = 6`, `ATLAS_ROW.WOOD_WALL = 7`) in `bakeTerrainCache()` (only re-baked on `terrainDirty` or every 20 ticks).
    - **Zero-Bloat Upgrade Path:** Either add 2 new 16-mask atlas rows in `bakeTileAtlas()` (e.g., `HARDWOOD_WALL` / `ASHLAR_WALL` + `IRON_DOOR` / `REINFORCED_DOOR`), **or** even leaner, store a single `tile.wallTier = 0 | 1 | 2` (or dedicated tile defs `HARDWOOD_WALL`, `ASHLAR_WALL`, `IRON_DOOR` starting at tile ID `34+` so `isEnclosureBarrier()` & `isWallConnectTile()` treat them seamlessly as connected walls/doors with fireproof iron hinges and high integrity `220`/`500`, plus subtle brass/iron corner rivets & dressed ashlar quoins baked directly into `atlasCanvas`!). Note: `world.isEnclosureBarrier()` (world.js#L1155) and `renderer.js:isWallConnectTile()` (renderer.js#L178) are the ONLY two central predicates to extend for auto-tiling and room enclosure!

---

### **3. Genius VIP Targeting & Protection (Current State + Zero-Allocation Hook Design)**

- **What Exists Today:**
    
    - **Targeting:** **None specifically for Geniuses.**
        - `tryBloodthirstyHunt()` (npc_crime.js#L2079-L2104) scores solely by `darkBonus - tr * 10 - d * 0.7` (ignores `other.geniusRole`).
        - `tryPremeditatedMurder()` (npc_crime.js#L2150-L2180) targets only `vendettaTargetId`, deep negative trust, or desperate food robbery.
        - Nocturnal Outlands exile raids (`trySpawnNocturnalExileIncursion`, world.js#L6986-L7069) choose `'ambush'` (worst trust / vendetta), `'squat'`, or `'pilfer'` (unlit food storage)—no VIP/forge/genius-estate prioritization yet.
    - **Protection:** **Only generic kin/clan/self-defense.**
        - `checkDefendAttackedKin()` (npc_social.js#L2273-L2295) only rallies `[loyal]` allies (`partnerId`, `isCloseKin`, `trust >= 0.62`) or same-clanmates within `12` tiles _after_ combat has already started.
        - `Watchman` daytime posts (npc.js#L3317-L3330) only anchor to the `Stone Gaol` and `Mead Hall`—never to a Genius's forge/farmstead or escorting a threatened Genius.
        - `✦ Sleuth` has yard-trespass immunity (npc_crime.js#L878) and combat disengagement (npc_crime.js#L1637), but no bodyguard escort.
- **Cleanest Zero-Allocation Hook Design for Genius VIP Threat & Protection:**
    
    1. **Zero-Alloc VIP Threat Cache (`world._vipCache`, refreshed once per tick alongside `_specCov` in `world.js`):**
        - Track a tiny fixed-capacity flat summary (at most `4` living Geniuses total: `2` Cultivators + `1` Sleuth + `1` Blacksmith) inside a reused array/typed buffer (`world._vipIds = new Int16Array(8)`, `world._vipCount = 0`, `world._vipThreatLevel = new Uint8Array(8)`).
        - Threat level rises organically from **world state** (no scripted timers): active murders in town, active `outlands` exiles, rival Clan feuds involving the Genius's estate, or exposed dark-trait villagers nearby.
    2. **VIP Targeting Hooks (`npc_crime.js` & `world.js`):**
        - In `tryBloodthirstyHunt()` & `tryPremeditatedMurder()`: give `[covetous]`, `[bloodthirsty]`, `[zealot]`/`[doomsayer]` (fear of "unnatural craft"), or rival-clan `[vengeful]` killers a clean score bonus (`+10` to `+14`) when targeting an isolated Genius (`other.geniusRole && !this.isClanmateOf(other)`), while keeping witness-clearance checks intact so bodyguards physically deter ambushes!
        - In `trySpawnNocturnalExileIncursion()`: allow vengeful/covetous Outcasts to roll a `'sabotage_vip'` / `'raid_forge'` mission targeting a Genius's forge/paddock/estate or ambushing an unguarded Genius!
    3. **Watchman & `[Loyal]` Bodyguard Escort Hook (`npc.js` & `npc_social.js`):**
        - **Deterrence via Physical Presence:** Because `countWitnessesNear()` and `getCrimeSightRanges()` already check nearby awake NPCs, simply placing an armed `Watchman` (or `[loyal]` clanmate/friend with `trust >= 0.55`) within `3–5` tiles of a Genius **automatically blocks secret assassinations through pure physics/visibility math**—zero special-case immunity flags needed!
        - Add a lightweight `npc._guardingVipId` integer field (plus `_guardShiftUntil` timer to prevent `LOOP_WARN` oscillation):
            - During dusk/night or when `world._vipThreatLevel[k] > 0`, a free non-Sleuth `Watchman` (especially one armed with iron gear or elected by the Council) or a `[loyal]` high-trust ally (`!pacifist && !coward`) takes a `55–75`-tick escort/post shift (`"Escorting ✦ [Name]"` / `"Guarding [Name]'s forge"`) staying within `2–4` tiles of the Genius or their workshop door.
            - In `checkDefendAttackedKin()` (npc_social.js#L2282), add `Boolean(victim.geniusRole && (this.calling === 'Watchman' || (this.hasTrait('loyal') && this.getTrust(victim.id) >= 0.45)))` so guards and loyal protectors immediately intercept any attacker targeting a Genius within `12` tiles!