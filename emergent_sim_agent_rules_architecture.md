# AGENTS.md — Emergent Society Simulation (`v0.4.0` Baseline)

## 1. Project Vision & Core Philosophy (STRICT RULES)
This project is an autonomous, agent-based emergent society sandbox rendered on an HTML5 2D Canvas. There is **no player-controlled god-architect** and **ZERO hardcoded tech trees**.

1. **No Fake Tech Unlocks:** Never write rules like *"Gather 50 wood to unlock Stone Masonry"* or *"On Day 10, unlock Bridges."* Every invention or behavioral shift **must** emerge dynamically from **physical world consequences** + **associative trauma/observation memory** + **utility math**.
2. **Physics First, Not Scripted Interactions:** All environmental hazards (wildfires, structural wind/rain rot, food spoilage, thermal berry dehydration, shelter heat retention) run on a cellular automata grid (`world.js`) driven by `temp`, `moisture`, `fuel`, `ignition`, and `integrity`.
3. **Observability & Entertainment:** Watching the simulation is the primary gameplay loop. All emergent behaviors must surface clearly via overhead thought/speech bubbles (`npc.say()`), the live **World Chronicle** event log, heatmap toggles (`Thermal`, `Moisture`, `Integrity`), and the clickable **NPC / Storage Inspector**.

---

## 2. File Structure & Namespace Architecture
The project uses **Modular Vanilla JavaScript** attached to a global `window.Sim` namespace (loaded via classic `<script>` tags in `index.html`) so it runs cleanly both via VS Code Live Server and direct `file://` double-clicking without ES-module CORS errors.

```text
emergent-sim/
├── AGENTS.md       # Architecture, rules, & roadmap for AI coding agents
├── index.html      # Topbar telemetry, speed/view controls, Canvas, & Sidebar Inspector
├── style.css       # Dark-mode telemetry UI & inspector styling
└── src/
    ├── config.js   # Sim.CONFIG: Grid dimensions, max pop/carry, tile physical constants, names
    ├── world.js    # Sim.World: Procedural river/resource map, weather/wind, heat/fire/rot/spoilage automata
    ├── npc.js      # Sim.NPC: Biological drives, DNA genetics, associative memory, BFS pathfinding, life stages
    └── main.js     # Fixed-step accumulator loop, 60fps Canvas renderer, overhead bubbles, click inspector
```

*Note on Cache Busting:* When adding new properties to `Sim.CONFIG` or `Sim.NPC`, bump the `?v=XX` query string on the `<script>` tags in `index.html` and `Sim.BUILD_VERSION` in `src/npc.js` (displayed live in `#ui-version`).

---

## 3. Critical Performance & Stability Constraints (DO NOT VIOLATE)
Earlier iterations suffered main-thread freezes from recursive functions and garbage-collection (GC) churn. Preserve these engineering guardrails at all times:

* **Zero-Allocation Pathfinding (`src/npc.js`):** Never allocate `new Set()`, object literals `{x, y}`, or template strings `` `${x},${y}` `` inside BFS flood-fills or inner loops. Always use the pre-allocated flat typed-array stamp buffers (`Sim._stampGrid`, `Sim._nextStamp()`, `Sim._qx`, `Sim._qy`, `Sim._fx`, `Sim._fy`, `Sim._st`) with hard node-visit ceilings (`head < 320`).
* **Zero-Allocation Thermodynamics (`src/world.js`):** Reuse `this.heatDelta` (`Float32Array(w * h)`) via `.fill(0)` each tick rather than allocating nested arrays.
* **No Recursive AI Actions:** Methods like `workOnBridge()`, `seekAndHarvest()`, and `handleStorageAndPreservation()` must advance linearly per tick with timeout counters (`ticksSpent`) and **never** call themselves recursively.
* **Crash-Proof Render Loop (`src/main.js`):** Keep `requestAnimationFrame(loop)` at the **very top** of `loop()`, cap `tickAccumulator` (`stepsThisFrame < 3`) to prevent spiral-of-death lag spikes, cache `ctx.measureText` widths on `bubble.boxW`, and keep `stepSimulation()` / `draw()` inside the `try/catch` block that logs engine errors to the World Chronicle.

---

## 4. Current Baseline Capabilities (`v0.4.0`)
* **Thermodynamics & Weather (`world.js`):**
  * 24-hour day/night ambient temperature wave, dynamic wind vectors pushing heat downwind, and `Clear` / `Rain` / `Drought` cycles.
  * Spontaneous ignition when `tile.temp >= tile.type.ignition + tile.moisture * 145`.
  * Untreated wood structures (`WOOD_WALL`, `WOOD_BRIDGE`, `WOOD_CRATE`, `DRYING_RACK`) lose `integrity` and rot in high moisture/wind; `WOOD_BRIDGE` collapses back into `WATER`.
  * Living forest ecology: trees slowly seed saplings onto nearby grass; ash regenerates into grass; berry bushes regrow berries.
* **Storage & Thermodynamic Food Preservation (`world.js` & `npc.js`):**
  * Physical carry limit (`MAX_CARRY: 8` for adults, `4` for children). Raw berries rot in warm/damp pockets (`stepPocketSpoilage`) and inside uninsulated `WOOD_CRATE`s.
  * Witnessing rot raises `memory.spoilAwareness`, prompting NPCs to invent **Drying Racks** (`2 Wood` placed 2 tiles from campfires where warm dry air `20°C–135°C` dehydrates `berries` into long-lasting `rations`) and cool, dry, fireproof **Stone Granaries** (`3 Stone` placed 4 tiles away from fire heat).
* **Engineering & Anti-Trap Pathfinding (`npc.js`):**
  * True bounded BFS routing over land and bridges.
  * Self-trap detection (`checkAndEscapeTrap`): if reachable pocket `< 8` tiles, NPCs dismantle an adjacent wall to escape rather than starving in a corner.
  * Emergent river bridging (`WOOD_BRIDGE` and stone upgrades to `STONE_BRIDGE`).
* **Generations, Genetics & Mentorship (`npc.js`):**
  * Life stages: `Child` (0–5d, smaller dot, stays near camp, shadows adults to absorb mentorship), `Adult` (5–54d, full builder/parent), `Elder` (54d+, silver-white outline, 2x campfire teaching rate/strength, dies naturally around 64–82d).
  * Surplus-gated reproduction: healthy, warm, fed adults near a campfire with camp food reserves (`>= 5`) birth `Gen N+1` children with blended parental `dna` (`±12%` mutation) and 38% initial parental `memory`.

---

## 5. Upcoming Iteration Roadmap (`v0.5+`)
When asked to build the next major milestones, follow this natural progression unless directed otherwise:

### Next Up: `v0.5` — Trust, Morality, Theft, Combat & Factions
* **DNA Additions:** Add `aggression` (0.0–1.0) and `empathy` (0.0–1.0) to `npc.dna` (inherited genetically like other traits).
* **Individual Relationship Ledger:** Map of `npcId -> trust` (`-1.0` blood enemy to `+1.0` bonded kin). Sharing campfires, mentoring, parenting, and gifting food to starving peers raises trust; theft or violence tanks trust and creates grudges among witnesses.
* **Desperation & Crime:** When starving/freezing and unable to forage, high-empathy NPCs ask allies for food, whereas high-aggression / low-empathy NPCs may **steal from another camp's crate/granary** or **mug a weaker NPC**.
* **Collective Defense, Tools & Factions:**
  * Crafting simple tools/weapons (`Wooden Club`, `Stone Axe/Spear`) that speed up harvesting *and* boost combat power.
  * High-trust allies near a victim jump in to defend them, driving raiders across the river or killing them—organically forming rival **Tribes / Factions** (e.g., North Bank vs. South Bank settlements with distinct camp ownership).

### Future Horizons (`v0.6+`)
* **Enclosed Roofed Houses & Hearths:** Detecting fully walled rooms with doorways to provide superior rain protection and winter insulation.
* **Agriculture / Berry Cultivation:** High-spoil/forage-experienced NPCs deliberately planting berry seeds on irrigated fertile dirt near the river.
* **Specialization & Trade:** Bartering surplus `Dried Rations` or `Stone` between peaceful neighboring camps across bridges.