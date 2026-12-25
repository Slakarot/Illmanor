
Here is the read-only architectural and behavioral audit of the live `v1.5.3` codebase across npc.js, npc_survival.js, npc_estates.js, npc_social.js, npc_crime.js, traits.js, and world.js. No files were modified.

---

## **1. Exact `runActiveDecision` Priority Waterfall (npc.js)**

|Step|Lines|Handler(s)|Category|
|---|---|---|---|
|**-3 to -0.5**|`2058–2094`|Gaol inmate, Outlands exile sprint/raid, Condemned fugitive, Town-wide `"Exile Spotted!"` shelter/hunt|Hard Status / Town Alert|
|**0 to 0e**|`2095–2180`|`stepCombat`, condemned execution, Outcast perimeter avoidance, Coward flee, Peacemaker breakup, Loyal kin/clan defense, crime scene/indoor corpse panic, blood washing, **Emergency Vitals** (`hunger < 18` → `withdrawFoodFromStorage`; `warmth < 25` → `handleWarmthNeed`), `stepCommittedJourney`|Reflex / Emergency|
|**1**|`2187–2245`|Eat carried food (`hunger < prof.eatThreshold`, default `56`) else `withdrawFoodFromStorage(world)`|Survival (Shopping first)|
|**1b–1e**|`2247–2325`|**High-urge Dark Crimes** (`tryBloodthirstyHunt` `≥ 0.85`, `tryPremeditatedMurder`, `tryPyromaniacArson` `≥ 0.85`), `tryDesperationCrime` (`hunger < 25`), clean Genius composure rest, Watchman burnout leave|Dark Crimes / Mental Guard|
|**2–2.0c**|`2327–2422`|`handleWarmthNeed` (`warmth < 42` or `_warmingTarget`), `stepExitIndoorsFirst`, **Sticky `≥ 120`-tick Errands** (`eureka_ledger`, `harvest_haul`, `dusk_lamps`, `partner_hearth`, `council_lobby`)|Warmth / Sticky Locks|
|**2a–2c**|`2424–2464`|`tryHealWounded`, `tryAdoptOrphan`/`tryCaregiveFamily`, `tryGiftFood`|Caregiving / Altruism|
|**3**|`2465–2480`|**Urgent Hunger** (`hunger < urgentHunger`, default `44`): `withdrawFoodFromStorage` → fallback `seekAndHarvest(BERRY_BUSH)`|Survival (Foraging)|
|**3b–3e**|`2481–2578`|Childhood, spark stomping, `checkCampTrespassers` (`3c`), `tryPremeditatedMurder` (`3c2`), `stepInvestigateMurder` (`3c3`), grief/memorial (`3d`), night sleep curfew (`3e`)|Defense / Crime / Curfew|
|**3f0–3f**|`2597–2636`|Tier-3 Fanatics (`Vengeful` stalk, `Homewrecker` courtship, lobbying); **Secret Dark Impulses** (`tryPyromaniacArson`, `tryCorruptCultivatorSabotage`, `tryTurfWarRetaliation`, `tryCovetousPilfer`, `tryPoacherSkim`)|Dark Crimes / Schemes|
|**3e(rep)–3f(desk)**|`2638–2654`|Breached-roof repair (`tryStartDamagedHomeRepair`), `tryCraftEurekaLedgerDesk`|Shelter / Eureka Build|
|**3g**|`2656–2669`|**Eureka Specialist Priority:** `stepSleuthDuty` & `stepCultivatorDuty` with `{ allowLedgerFallback: !deferLedgerFallback }`|**Eureka Duties**|
|**4 (Tavernkeep)**|`2671–2677`|`stepTavernkeepDuty` (`06:00–23:00`, healthy, active Mead Hall) _(newly promoted)_|**Tavernkeep Duty**|
|**4**|`2679–2681`|**`handleStorageAndPreservation`** (racks, stashing, curing fires, **`tryBuildStorageStructure`**) — **runs BEFORE all other Callings (`6b2`)!**|**Generic Grunt / Build**|
|**4a–4a3**|`2683–2792`|Weather indoor shelter (`4a`), Pampered comfort (`4a2`), Evening Tavernkeep/Patronage (`4a2b`), Dusk Hearth & Social block (`4a3`)|Weather / Social / Dusk|
|**4b–4c**|`2794–2814`|`tryReproduce`, `tryCourtship`, **`tryCraftTool`** (chops wood / quarries stone!)|Kinship / **Generic Craft**|
|**5**|`2816–2830`|**Cold Fear & Autumn/Winter Firewood Chopping** (`seekAndHarvest(T.TREE)`) — **runs BEFORE Calling duties (`6b2`)!**|**Generic Grunt**|
|**6–6b1b**|`2832–2895`|Active bridge/home project, ruin recovery, homeless claiming/building, Civic Gaol (`6b1`), Civic Mead Hall (`6b1a`), `maintainAndFurnishHome` (`6b1b`, `28%` roll)|Housing / Civic Build|
|**6b1c**|`2897–2916`|Eureka fallback (`allowLedgerFallback: true`) & ancestral ledger study|Eureka Fallback|
|**6b2**|`2918–2927`|**`stepCallingDuty`** (`Hearth Priest`, `Watchman`, `Healer`, `Gravetender`, `Tavernkeep`, `Mason`, `Provisioner`, `Grove Tender`, `Drifter`) — **only `62%` chance unless already committed/arrived!**|**All Other Callings**|
|**6c–6d**|`2929–2941`|`isSecure` home furnish / `stepLeisureAndSocial`, Elder mentorship|Leisure / Elders|
|**7**|`2943–2950`|**Daytime Surplus Berry Foraging** (`seekAndHarvest(T.BERRY_BUSH)`, `100%` day roll when `!isSecure && personalFood < 5`)|**Generic Grunt**|
|**8**|`2952–2960`|**`handleBuildingAndGathering`** (bridges, firebreaks, ruin salvage, home furnish/annex, cobble roads, **`Stocking berries`**, **`Chopping winter firewood`**)|**Generic Grunt / Build**|
|**Fallback**|`2962`|`stepLeisureAndSocial` (Gaol charity, road paving, dusk stroll, visiting friends, hearth idling, wandering)|Idle / Wander|

### **Key Structural Finding on `stepCallingDuty` vs. Generic Survival**

- **`stepCallingDuty` sits way down at Step `6b2` (npc.js:2918)** — **BELOW** `handleStorageAndPreservation` (Step `4`), `tryCraftTool` (Step `4c`), Autumn/Winter firewood chopping (Step `5`), and `maintainAndFurnishHome` (Step `6b1b`). Furthermore, Step `6b2` only fires on a **`62%` roll** (`Math.random() < 0.62`, line `2925`) when a specialist isn't already mid-walk, meaning **38% of idle daytime ticks skip `stepCallingDuty` altogether** and drop straight into Step `7` (wild berry foraging) and Step `8` (`handleBuildingAndGathering`)!

### **Does Step `3g` Still Starve Born-Corrupt Geniuses?**

- **No longer starved** after our recent patch:
    - `1b` (`tryBloodthirstyHunt`, `tryPremeditatedMurder`, `tryPyromaniacArson`), `3c2` (`tryPremeditatedMurder`), `3f0` (Fanatics), and `3f` (`tryCorruptCultivatorSabotage` / `blighted_ration_gift`, `tryTurfWarRetaliation`, `tryCovetousPilfer`, `tryPoacherSkim`) all execute **above `3g`**.
    - `shouldDeferLedgerFallbackIn3g()` (npc.js:631) defers idle ledger research in Step `3g` during Dusk/Night, when missing a tool, or whenever a corrupt/dark/`homewrecker` Genius has an urge `≥ 0.65`, active feud/vendetta, eligible `homewrecker` window, or `_specialCd <= 0`, keeping `4a2b` (Tavern), `4b`/`4b2` (`homewrecker` affairs), and `4c` (`tryCraftTool`) reachable while Step `6b1c` retains the idle ledger fallback.
    - Inside `stepSleuthCrimeAndProfiling()` (npc_crime.js:3883), Corrupt Fixer `framed_suspect` now runs above foul-weather shelter, `analyzeAtCaseLedger()` caps Corrupt Fixer progress at `0.90` instead of deleting it, and violent/lethal Born-Corrupt `✦ Sleuth`s no longer auto-disengage in `stepCombat()`.
    - **One subtle remaining gap for v1.6.0:** `tryCorruptCultivatorSabotage` (npc_crime.js:3717) still requires carried food (`grain/rations/berries >= 1`), and `tryCovetousPilfer` / `tryPoacherSkim` in Step `3f` still roll `0.45` / `0.40` before falling into Step `3g` (though deferring ledger fallback keeps them from getting trapped).

---

## **2. Calling-by-Calling "Leakage" Matrix (9 Callings + 2 Eureka Branches)**

|Calling / Branch|(a) Current Specialist Duties (`stepCallingDuty` / Dedicated Step)|(b) Generic Grunt Leakage (Above `6b2` OR When Duty Returns `false`)|(c) Day Shift (`06:00–18:00`) Physical Dwell / Anchor|
|---|---|---|---|
|**Watchman**|Craft club/axe, arrest tavern brawlers, feed Gaol prisoners, investigate murders, build Stone Gaol, relight/build civic lamps, monitor exposed dark-trait villagers, street patrol (npc.js:3099).|**High leakage above `6b2`:** Hits Step `4` (`handleStorageAndPreservation` + outdoor granary/rack building), Step `5` (chopping firewood), and the `38%` skip roll at `6b2` drops them into Step `7` (wild berry foraging) & Step `8` (`handleBuildingAndGathering`: bridges, firebreaks, ruin salvage, berry/wood stocking).|**No workplace anchor.** Constantly roams random room doors / random `7–15` tile points (`Patrolling village streets`). Never posts up at the Stone Gaol or Mead Hall entrance.|
|**Mason**|Build Stone Gaol, `stepLightMaintenance`, salvage stone ruins, furnish own home, build civic lamps, upgrade neighbor wood walls to stone, quarry up to `3` stone (npc.js:3277), pave cobble roads (`Step 8` & `stepLeisureAndSocial`).|Hits Step `4` (berry drying racks & storage hauling), Step `5` (firewood chopping), and on `38%` `6b2` skip or when stone ≥ 3 drops into Step `7` (wild berry foraging) & Step `8` (`Stocking berries`, `Chopping winter firewood`).|**No workshop/yard anchor.** When stone ≥ 3 and no walls/roads need work, falls into `stepLeisureAndSocial` (wanders village or sits at home/fire).|
|**Provisioner**|`handleStorageAndPreservation(world, log, false)` (collect/hang racks, stash rations/berries, stoke curing fires, build racks/granaries), harvest berries when storage has room (npc.js:3338).|In **Winter** (`world.season === 'Winter'`), berry harvesting is skipped so Provisioners fall through `6b2` into Step `5` (chopping trees), Step `8` (`handleBuildingAndGathering`: bridges, firebreaks, ruin salvage, firewood chopping).|**No smokehouse/granary hub dwell.** In Winter or when racks/granaries are quiet, wanders aimlessly via `stepLeisureAndSocial`.|
|**Grove Tender**|Plant berry groves near water (`tryPlantBerryGrove`, non-Winter, `55%` roll), chop sustainable hearth timber up to `4` wood (npc.js:3352).|**Very high leakage:** Once `wood >= 4` (or `treeCount <= 60`, or Winter), `stepCallingDuty` returns `false`! Drops into Step `4` (stashing wood + building outdoor granaries/racks), Step `7` (wild berry foraging), and Step `8` (bridges, ruin salvage, masonry).|**No grove/woodyard anchor.** Once carrying `4` logs, drops them in Step `4` and wanders or runs generic builds.|
|**Healer**|`tryHealWounded`, `tryAdoptOrphan`, `tryCaregiveFamily` (npc.js:3209) + Steps `2a`/`2b` + Gaol ration delivery in `stepLeisureAndSocial`.|**Massive leakage:** Whenever nobody is wounded or hungry (most of the day!), `stepCallingDuty` immediately returns `false`. Healers spend **~80% of Day Shift** in Step `4` (racks/granaries), Step `5` (woodchopping), Step `7` (berry foraging), and Step `8` (`handleBuildingAndGathering`).|**No infirmary/hearth anchor.** Completely generalist hunter-gatherer between injuries.|
|**Hearth Priest**|Counsel Gaol inmates, dusk feud mediation, comfort grieving/anxious (`psyche < 40`), bless Memorial Cairns, dusk streetlamps, **`Leading hearth gathering`** around a lit hearth (npc.js:2971).|**Moderate leakage above `6b2`:** Hits Step `4` (storage/racks/granaries), Step `5` (woodchopping), and `38%` `6b2` skip roll sends them to Step `7`/`8` (berry foraging, bridges, ruin salvage).|**Has a soft anchor** (`Leading hearth gathering` within `2` tiles of a lit hearth/campfire), but only reached if they survive Steps `4–6b1b` AND pass the `62%` `6b2` roll.|
|**Gravetender**|Forensic autopsies (`stepInvestigateMurder`), burials (`stepMemorialBurialV120`), emergency indoor burials, street-cairn reinterment, tend cemetery graves & lamps (`360`-tick cd), **`handleStorageAndPreservation`**, cut `3` lantern wood (npc.js:3217).|**Explicitly calls `handleStorageAndPreservation(world, log, false)` inside `stepCallingDuty` (line `3264`)!** Plus `360`-tick grave-tend cooldown sends them straight into Steps `4`, `5`, `7`, and `8` (berry picking, outdoor granaries, bridges).|**No persistent cemetery dwell.** Visits cemetery once every `360` ticks, then acts as a generic lumberjack/forager/builder.|
|**Tavernkeep**|Stoke Mead Hall hearth, Evening Bar Shift (`17:30–23:00`), Daytime safe-surplus brewing (`06:00–17:30`), and _(newly added)_ Daytime off-brew Mead Hall repair, hearth firewood, nearby drying racks, and indoor cleaning/tending (npc_survival.js:1904).|**Recently sealed** during `06:00–23:00` (promoted ahead of Step `4` in npc.js:2671 and blocked from outdoor granary/crate builds). Only leaks if `hunger <= 42`, `warmth <= 40`, or no Mead Hall exists.|**Strong workplace anchor:** Rotates cleanly between Vat, Bar Counter, Tables, and Hearth inside the Mead Hall (`Tending Mead Hall hearth & casks` / `Cleaning Mead Hall tables & casks`).|
|**Drifter / Villager**|**Drifter:** `tryPoacherSkim` (if `[poacher]`), step outdoors, `Drifting on the village fringe` (npc.js:3364). **Villager:** Skips `6b2` entirely (`role === 'Villager'`).|Both hit Steps `4`, `4c`, `5`, `6–6b1b`, `7`, `8` — full Day-1 hunter-gatherers & generalist builders. _(Even Drifters hit Step `4` storage/granary building & Step `5` woodchopping before `6b2`!)_|**No anchor.** Drifters roam edges; Villagers forage/build all day or wander in `stepLeisureAndSocial`.|
|**`✦ Cultivator`**|Step `3g`: Build/maintain Estate, `3x3` Crop Plot, `3x3` Livestock Paddock, `Seed Ledger`, harvest/haul grain/meat/leather, feed/tend plots, indoor `Researching yields at Seed Ledger` (npc_estates.js:6056).|Exempt from Steps `4`, `5`, `7`, and `8` grunt chores via `isEurekaChoreExempt(world)` (when village food `≥ 15`). Still hits `4a2b`/`4b`/`4c` when ledger fallback defers.|**Strong estate/farmstead anchor:** Cycles between Crop Plot, Paddock, Larder, and indoor `Seed Ledger` desk.|
|**`✦ Sleuth`**|Step `3g`: Craft `Case Ledger`, investigate crime scenes, question witnesses, shadow prime suspect, preemptive behavioral profiling (incl. evening Tavern eavesdropping), Corrupt Fixer framing/blackmail, indoor `Analyzing clues at Case Ledger` (npc_crime.js:3789).|Exempt from Steps `4`, `5`, `7`, `8` grunt chores via `isEurekaChoreExempt(world)` and decoupled from Watchman beat chores when another Watchman lives.|**Strong home/study + surveillance anchor:** Indoor `Case Ledger` desk, discreet `3–4` tile observation, and evening Tavern stakeouts.|

---

## **3. Supply & Shopping vs. Hunter-Gatherer Loops**

### **A. Food Acquisition Thresholds (Shopping vs. Wild Foraging)**

|Trigger / Step|Threshold|Pulls from Storage First?|Wild Harvest Fallback (`T.BERRY_BUSH`)|
|---|---|---|---|
|**Step `0d` Emergency** (npc.js:2161)|`hunger < prof.panicHunger` (default `18`) & empty pockets|**Yes:** `withdrawFoodFromStorage` (radius `24` friendly, or `36` emergency clan relief when `< 28`/`38`)|None in `0d`; drops to Step `3`|
|**Step `1` Normal Eating** (npc.js:2190)|`hunger < prof.eatThreshold` (default `56`, Glutton `74`, Ascetic `40`) & empty pockets|**Yes:** `withdrawFoodFromStorage` (`1` item per trip — **causes frequent repeat trips!**)|None in Step `1`; drops to Step `3` if backoff active (`60` ticks)|
|**Step `3` Urgent Hunger** (npc.js:2466)|`hunger < prof.urgentHunger` (default `44`) & `personalFood === 0`|**Yes:** `withdrawFoodFromStorage` first|**Yes:** immediately falls back to `seekAndHarvest(T.BERRY_BUSH, maxRad 14–24)` if storage empty or on `60`-tick backoff|
|**Step `7` Surplus Foraging** (npc.js:2944)|**ANY non-Eureka adult** with `!isSecure && personalFood < 5 && freeCarrySpace >= 2 && campHasStorageRoom`|**NO!** Never checks if Provisioners/Cultivators exist or if village food is already healthy|**100% Day Shift roll** → sends Watchmen, Masons, Healers, Priests, Gravetenders into the woods for berries|
|**Step `8` `handleBuildingAndGathering`** (npc_estates.js:1251)|**ANY housed non-Eureka adult** with `campFoodPerPerson < 7.5 && freeCarrySpace >= 2 && campHasStorageRoom`|**NO!**|Sends every calling out to `Stocking berries for winter` even when `isSecure` (`6.0`) was already satisfied (`6.0 < 7.5`)!|

**Critical Shopping Friction:** `withdrawFoodFromStorage()` (npc_survival.js:77–100) only withdraws **`1` single food item per visit** (`st.rations--`), NOT a day's pocket supply (`2–3` items). So a non-Provisioner walks across town to a granary, grabs 1 ration, eats it on the next tick, and has to trek right back a few hours later.

### **B. Firewood & Stone Acquisition Thresholds (Shopping vs. Harvesting)**

|Trigger / Step|Threshold|Pulls from Storage (`storage.wood`) First?|Wild Harvest (`T.TREE` / `T.STONE_NODE`)|
|---|---|---|---|
|**Step `2` `handleWarmthNeed`** (npc_survival.js:1209, `1370`)|`warmth < 42` (or locked `< 65`) and home hearth `fuel === 0` & `inv.wood === 0`|**Yes:** checks `storage.wood > 0` within `16` tiles, takes `min(2, st.wood, freeSpace)`|Falls back to `seekAndHarvest(T.TREE, 28–36)`|
|**Step `5` Cold Fear / Autumn-Winter Prep** (npc.js:2817)|**ANY non-Eureka adult** with `Autumn` (`caution > 0.32`) or `Winter` (`inv.wood < 2`) or `!isSecure && coldFear > 0.35`|**NO!** Never checks `storage.wood` in communal crates/granaries!|Sends **every villager** into the forest chopping trees (`Chopping winter woodpile` / `Gathering firewood`), even if communal woodpiles are full!|
|**Step `8` `handleBuildingAndGathering`** (npc_estates.js:1257)|**ANY housed non-Eureka adult** in Autumn/Winter with `inv.wood < 3 && freeCarrySpace >= 2`|**NO!**|Sends every calling chopping trees (`Chopping winter firewood`)|
|**Step `4c` `tryCraftTool` & `maintainAndFurnishHome` & `tryBuildStorageStructure`**|Crafting axe/club, furnishing cabin, repairing woodwork/stone|**NO!** `tryCraftTool`, `maintainAndFurnishHome`, `workOnHomeProject`, and `tryBuildStorageStructure` **never check `storage.wood`** — they always walk straight to `T.TREE` or `T.STONE_NODE`! _(Note: `storage` doesn't even hold `stone` yet — only `berries`, `rations`, `wood`, `grain`, `smokedMeat`, `curedLeather`.)_|Always walks out to chop trees / quarry stone nodes personally|

### **C. Why the `Tavernkeep` Previously Built 14 `STONE_GRANARY` Tiles Behind the Mead Hall**

In the original `v1.5.3` code before our hotfix:

1. `handleStorageAndPreservation` (Step `4`, running before `stepTavernkeepDuty` in Step `6b2`) locked `camp` onto the `9x7` Mead Hall's auto-lit winter `HEARTH` at `(x0+1, y0+3)` (npc_survival.js:462).
2. `tryBuildStorageStructure` placed `STONE_GRANARY` on Chebyshev ring `rad = 4` (`dy = -4, dx = -4..+4`, then `dx = -4, dy = -3..+3`) — directly behind the north wall and beside the west wall of the `9x7` Mead Hall.
3. Because the Mead Hall's door is on the south wall `(x0+4, y0+6)`, walking from inside the NE Brewing Vat `(x0+7, y0+1)` out the door and around to `(hearthX - 4, hearthY - 4)` took **`> 22` BFS steps**. Thus `findNearestReachableStorage(world, 22, (t) => t.type === T.STONE_GRANARY && !t.isIndoors)` returned **`null`** every single time!
4. With no utilization check, no neighborhood/village cap, and no spacing guard, the `dy = -4` / `dx = -4` loop sequentially filled all 14 adjacent tiles shoulder-to-shoulder. _(This specific bug is now fixed via `evaluateCommunalStorageNeed`, `canPlaceOutdoorCommunalStorageAt`, and daytime `stepTavernkeepDuty` priority.)_

---

## **4. Vigilante Mobbing vs. Watchman Delegation**

### **Who Currently Reacts & Chases?**

|Incident Type|Entry Point(s)|Who Physically Chases / Fights Today?|
|---|---|---|
|**(a) Yard / Interior Trespassers**|`checkCampTrespassers` (npc_crime.js:821), called at Step `3c` for **every non-pacifist, non-coward, non-Sleuth villager**|**Any resident/owner** within `11` tiles of home (`isVigilant` = `Watchman` or `Paranoid` anywhere on map) personally enters `stepCombat` against `suspiciousTrespasser`, `isTurfEnemyOnYard`, `hatedExile`, or `hostileOutsider` within `4–7` tiles. Zero Watchman delegation.|
|**(b) Spotted Returned Exiles**|`world.triggerExileSpottedAlert` (world.js:6923) → `stepHuntSpottedExile` (npc_crime.js:3668) at Step `-0.5`|**Massive vigilante mob!** Line `6969` rallies EVERY warm, fed non-child/non-coward adult within **`34` tiles** who is **`isWatchman|
|**(c) Illicit Squatters**|`checkCampTrespassers` (npc_crime.js:867) & `tryClaimEmptyHome` (npc_estates.js:675)|**Watchmen** (dist `<= 11`) AND **legitimate estate owners** (dist `<= 8`, or immediately upon reclaiming an abandoned house) personally start combat to evict Exile squatters. Non-Watchman owners never summon a Watchman first.|
|**(d) Caught Thieves**|`alertWitnessesAndDefenders` (npc_crime.js:406)|**Mobbing!** Line `437` sets `w.combatTargetId = thief.id` on **every non-pacifist witness** (`hp >= 30`) who is: `isVictim`, **`isClanmateOfVictim`**, `Watchman`, **`trustsVictim > 0.35`**, OR **`guardsCamp`** (anyone whose home is within `8` tiles of a raided store with `trust < 0.20`). A single pilfered berry rallies 4–8 bystanders into melee combat.|

### **Existing `world` & `NPC` Hooks Ready for Watchman Dispatch (Zero New Heavy Structures Needed)**

- **`world.exileAlertTimer`, `world.exileAlertTargetId`, `world.exileAlertX`, `world.exileAlertY`** (world.js:148) — already tracks active exile sighting coordinates & target ID!
- **`this.patrolTarget = { x, y, ticks, watchName }`** on `Watchman` (npc.js:3149) — already supports pointing a Watchman to a specific `(x, y)` hotspot with a label!
- **`world.activeCases`** & **`world.hasPendingThiefTribunal`** & **`npc.caughtTheftTimer`** — already track active criminal targets.
- **`this.hasOtherLivingWatchman(world, npcs)`** (npc.js:3100) & **`hasNonSleuthWatchman`** (world.js:6946) — already check whether live physical Watchmen exist (for Rule #1 fallback: if `0` living Watchmen exist, citizens defend themselves!).
- **Clean Dispatch Pattern for `v1.6.0`:** Add one lightweight reusable `world.dispatchAlert = { kind, targetId, x, y, expireTick, reporterId }` (zero allocation: overwrite flat fields on `world`, just like `exileAlert*`). When a non-Watchman spots a thief/squatter/exile/trespasser:
    - If **living non-Sleuth Watchmen exist** AND the witness lacks `[brawler]`, `[vengeful]`, `[bloodthirsty]` (and isn't directly attacked in self-defense): witness shouts `"Watchman!! [Thief/Exile/Squatter] at...!"`, writes `world.dispatchAlert`, sets nearest Watchman's `patrolTarget` / `_huntingExileId`, and **shelters or backs away** instead of joining melee!
    - If **0 living Watchmen exist** (Day 1 or all Watchmen dead) OR witness is `[brawler]`/`[vengeful]`/`[bloodthirsty]`/`[paranoid]` homeowner in their own bedchamber: falls back cleanly to personal confrontation (preserving Rule #1 & trait-driven free will).

---

## **5. Top 5 High-Churn "Headless Chicken" Culprits & Zero-Allocation `v1.6.0` Design Outline**

### **Culprit #1: `stepCallingDuty` Sits Below Generic Grunt Chores (`Steps 4, 5, 6b1b`) AND Rolls Only `62%` (`Step 6b2`)**

- **Code:** npc.js:2679 (`Step 4`), npc.js:2817 (`Step 5`), npc.js:2925 (`62%` roll at `6b2`), npc.js:2944 (`Step 7`), npc_estates.js:1251–1262 (`Step 8`).
- **Symptom:** Watchmen, Healers, Hearth Priests, Masons, and Gravetenders routinely ignore their vocation to hike across the map picking 2 wild berries, chopping 2 logs, or building drying racks.
- **v1.6.0 Fix:**
    - Promote `stepCallingDuty` (at `100%` during Day Shift `06:00–17:30`, no `62%` coin-flip) **above** generic Step `4` (`handleStorageAndPreservation` building) and Step `5` (woodchopping), mirroring what already works for `✦ Cultivator`/`✦ Sleuth` (`3g`) and `Tavernkeep` (`Step 4`).
    - Gate generalist **Step `5` (woodchopping)**, **Step `7` (wild berry foraging)**, and **Step `8` (`Stocking berries` / `Chopping winter firewood`)** on an emergent **Supply Sufficiency / Specialist Coverage** check (e.g., non-Provisioners skip surplus berry picking if `≥ 1` living `Provisioner`/`Cultivator` exists AND accessible village food per capita `≥ 3.5`; non-Grove-Tenders skip firewood prep chopping if `≥ 1` living `Grove Tender` exists AND accessible stored wood `≥ 6`). If specialists die or depots run dry, everyone seamlessly reverts to survival generalism (zero fake tech unlocks!).

### **Culprit #2: Single-Item Granary Trips (`withdrawFoodFromStorage`) & Zero-Shopping Wood/Building Supply**

- **Code:** npc_survival.js:77–100 (takes only `1` item), npc.js:2829 (`Step 5` never checks `storage.wood`), npc_survival.js:924 (`tryCraftTool` never checks `storage.wood`), npc_estates.js:3009 (`maintainAndFurnishHome` never checks `storage.wood`).
- **Symptom:** Specialists leave their posts repeatedly to walk 15 tiles for `1` ration, then walk 20 tiles into the forest to chop `2` trees when communal crates already hold `14` logs.
- **v1.6.0 Fix:**
    - Let `withdrawFoodFromStorage()` withdraw up to `min(2, freeCarrySpace(), avail)` (or `3` for `[glutton]`/`[hoarder]` when store has surplus `>= 6`) so a single "market trip" covers a full workday.
    - Add a shared `withdrawMaterialFromStorage(world, 'wood', needed, maxRad)` helper used by `Step 5`, `tryCraftTool`, `stepTavernkeepDuty`, `maintainAndFurnishHome`, and `workOnHomeProject` **before** calling `seekAndHarvest(T.TREE)`, and let `Grove Tender`s actively stock communal crates/granaries with firewood up to cap (`wood < 14`). Optionally allow `storage.stone` (stockpiled by `Mason`s) so homeowners/craftsmen pull from the stone depot instead of quarrying raw rock themselves.

### **Culprit #3: Missing Daytime Workplace Anchors for 6 of 9 Callings**

- **Code:** `Watchman` (npc.js:3152), `Healer` (npc.js:3209), `Gravetender` (npc.js:3230), `Provisioner` (npc.js:3338), `Mason` (npc.js:3277), `Grove Tender` (npc.js:3352).
- **Symptom:** Caught-up specialists have no "home post" during Day Shift, so they either fall into generic foraging/building or trigger random `wander()` loops across the valley.
- **v1.6.0 Fix (Populated Workplaces — zero-allocation coordinate anchors):**
    - **`Watchman`:** When caught up on arrests/gaol/lamps, alternate between **posting guard at the Stone Gaol / Mead Hall door / Town Crossroads** (stationary `35–50` tick watch shifts!) and short targeted patrols, instead of non-stop random door-to-door sprinting.
    - **`Healer`:** Dwell at home hearth / apothecary corner or beside the central civic hearth / Mead Hall when no one is wounded (`Preparing herbal poultices`), ready for rapid triage instead of hauling logs.
    - **`Gravetender`:** Dwell inside/around the Consecrated Cemetery (or nearest Cairn cluster) tending grounds & keeping vigil (`Keeping vigil at the cemetery`) rather than falling into `handleStorageAndPreservation` and forest logging.
    - **`Provisioner`:** Anchor at the main communal `DRYING_RACK` / `STONE_GRANARY` smokehouse yard (`Tending smokehouse & rations`) during Winter or when storage is full.
    - **`Mason`:** Anchor at their workshop/stone depot or civic project site (`Dressing stone blocks` / inspecting roads & structures) when village stone/walls are in good repair.
    - **`Hearth Priest`:** Keep `Leading hearth gathering` reliably active at the Mead Hall or central lit hearth (especially in bad weather & afternoons) without getting stolen by Step `4`/`5`/`7`.

### **Culprit #4: Village-Wide Vigilante Mobbing on Exile Sightings & Petty Thefts**

- **Code:** `world.triggerExileSpottedAlert` (world.js:6969) rallies every `trust <= -0.35` adult within `34` tiles; `alertWitnessesAndDefenders` (npc_crime.js:437) rallies every clanmate/friend/neighbor witness.
- **Symptom:** Every exile sighting or pilfered berry empties homes and workplaces across half the map, wipes active errands (`o.clearWorkErrand()`), and triggers 15-person Benny Hill chases.
- **v1.6.0 Fix:** Restrict automatic `triggerExileSpottedAlert` & theft pursuit to **`Watchman` + `[brawler]`/`[vengeful]`/`[bloodthirsty]`** (falling back to all armed adults ONLY when `0` living non-Sleuth Watchmen exist). Regular citizens raise the alarm (`world.dispatchAlert`) and shelter indoors (`stepShelterFromExileAlert`) or stay at their posts.

### **Culprit #5: Unthrottled Non-Mason Construction/Salvage & `stepLeisureAndSocial` Wandering**

- **Code:** `Step 6b1b` (`maintainAndFurnishHome` `28%` roll every tick for every housed adult, npc.js:2893), `Step 8` (`handleBuildingAndGathering` bridge-building `18%` roll & ruin-salvage `35%` roll for _every_ calling, npc_estates.js:1164, `1232`), and `stepLeisureAndSocial` falling through to outdoor `wander()`.
- **Symptom:** Random Healers/Priests/Provisioners impulsively decide to start river bridges, salvage distant ruins, or wander empty meadows instead of sitting in their own cozy cottages, visiting neighbors, or relaxing in the Mead Hall.
- **v1.6.0 Fix:**
    - Restrict spontaneous bridge building & ruin salvaging to **`Mason`, `[bridgewright]`, `[pathfinder]`, or `Villager`** (fallback to everyone only when `0` Masons/Villagers are alive).
    - Add a **Daytime Home / Civic Dwell Hysteresis** (`_dwellUntil` `60–90` ticks) inside `stepLeisureAndSocial` so `isSecure` idle villagers actually **inhabit** their own furnished rooms, visit a friend's hearth, or hang out at the Mead Hall / village square rather than jitter-wandering 1 tile every tick.