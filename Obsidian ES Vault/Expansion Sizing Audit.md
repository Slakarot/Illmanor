## **1. Current Dimensions, Canvas Sizing & Camera Zoom**

- **Config (config.js:5–7):**
    - `GRID_W = 64`, `GRID_H = 42` (`2,688` cells, aspect ratio `1.524:1`), `TILE_SIZE = 16`.
    - _(Minor hygiene note: `config.js:2` still declares `Sim.BUILD_VERSION = 'v1.5.3'`, overwritten by `npc.js`'s `'v1.6.0'`.)_
- **Canvas & Offscreen Buffers (main.js:8–9, main.js:142–153):**
    - `canvas.width = GRID_W * TILE_SIZE` (`1024px`), `canvas.height = GRID_H * TILE_SIZE` (`672px`).
    - `terrainCacheCanvas` and `lightCanvas` both match `canvas.width × canvas.height` (`1024 × 672` each).
    - Sprite atlases (`atlasCanvas`, `snowAtlasCanvas`, `winterTreeCanvas`) depend **only** on `TILE_SIZE` (`16px`) and do not grow with map size.
- **Ultrawide CSS Layout (style.css:199–205):**
    - `#sim-canvas` has **hardcoded `64 / 42`** in two places:
        - `width: min(100cqw, calc(100cqh * 64 / 42));`
        - `aspect-ratio: 64 / 42;`
    - On a `21:9` / `3440×1440` ultrawide (minus the `356px` sidebar), `.canvas-wrap` is height-constrained (`~1340px` tall), leaving horizontal pillarbox space when the map is `1.52:1`. Widening the map aspect ratio slightly (e.g., `~1.6:1` to `~1.75:1`) uses ultrawide horizontal space much better, as long as `style.css` is updated to match (or driven by a CSS variable set from `GRID_W / GRID_H` in `main.js`).
- **Camera Zoom (main.js:257–262, main.js:316–331, main.js:1279):**
    - `minZoom = 1.0` (hardcoded `Math.max(1.0, Math.min(3.5, ...))`), `maxZoom = 3.5`, initial `zoom = 1.0` (full map fitted to `#sim-canvas`), `cam.w = GRID_W / cam.zoom`, `cam.h = GRID_H / cam.zoom`.
    - `resetCamera()` resets to `1.0x`; `setFollowNpc()` auto-zooms to `2.2x` if `< 2.0x`.
    - Pan speed (`28 / cam.zoom` tiles/sec) and `draw()` viewport culling (`vMinX/vMaxX/vMinY/vMaxY`) already derive cleanly from `cam.x/y/w/h`.

---

## **2. Pre-Allocated Typed Arrays & Hardcoded Buffer Traps**

### **CRITICAL BREAKERS (Hardcoded sizes that WILL break if `GRID_W * GRID_H > 4096`)**

1. __Weighted A_ Buffers in npc_movement.js:5–12:_*
    - `_gCost = new Float32Array(4096)`
    - `_closedStamp = new Uint32Array(4096)`
    - `_heapSlot = new Int16Array(2048)` & `_heapF = new Float32Array(2048)` (with `heapPush` clamping at `2046`)
    - **Impact:** These are indexed by flat cell index `y * world.w + x` (`_gCost[idx]`, `_closedStamp[idx]`). On any map larger than `4,096` cells (e.g., `96×64 = 6,144`), every tile past index `4095` reads/writes out of bounds (`undefined`), silently breaking pathfinding across the southern portion of the map!
    - **Fix required:** Size `_gCost` and `_closedStamp` from `const maxCells = Sim.CONFIG.GRID_W * Sim.CONFIG.GRID_H;` and scale `_heapSlot` / `_heapF` (e.g., `Math.min(maxCells, 4096)` or `maxCells`, using `Int32Array` if `maxCells > 32767`).

### **Dynamic `GRID_W * GRID_H` Buffers (Safe — auto-scale at load/init)**

- **npc.js:5–12 (allocated at script load from `Sim.CONFIG`):** `Sim._stampGrid` (`Int32Array`), `_qx`, `_qy`, `_fx`, `_fy`, `_st` (`Int16Array`, all `maxCells`).
- **world.js:78–100 (allocated in `World` constructor from `this.w * this.h`):** `heatDelta` (`Float32Array`), `snowGrid` (`Float32Array`), `riverY` (`Int16Array(w)`), `_roomVis`, `_roomQx`, `_roomQy`, `_compIdx`, `roomGrid`, `structureEstateGrid`, `ruinEstateGrid`, `_prevStructEstateGrid`, `lotEstateGrid`, `lotContestedGrid`, `lightGrid`, `porchLanternGrid`, `trafficGrid` (`Uint16Array`), `roadGrid`, `cemeteryGrid`, `crimeHeatGrid` (`Float32Array`).
- **renderer.js:2274–2276 (allocated at script load from `cfg.GRID_W * cfg.GRID_H`):** `_dangerFrictionGrid`, `_ambushCorridorGrid` (`Uint8Array`).

### **Fixed Entity/Structure Caps (Worth Auditing for Bigger Villages)**

- **world.js:111–123:** `256`-slot room/estate arrays (`_roomEstateId`, `_estateParent`, `_rootPreferredEstId`, `_usedEstateIds`, `_litRoomHearth`, `_litEstateHearth`), `128`-slot `_clanCenterX/Y`. _(Fine up to ~250 rooms; bump to `512` if `MAX_POP` also grows.)_
- **main.js:28, 199–206:** `_suspectScratch` (`512`), `MAX_LIGHTS = 640` (`_lightX/Y/R/Kind`), `_occupiedRooms` (`256`), `MAX_PARTICLES = 180`. _(In large wildfires or sprawling lantern-lit towns, `MAX_LIGHTS = 640` could saturate; bumping to `1024` is negligible memory.)_
- **renderer.js:2262–2269, 2331:** `_turfLabel*` (`256`), `feudingLotMask` (`256`).

---

## **3. BFS Ceilings & Hardcoded Map-Dimension Assumptions**

1. __BFS / A_ Node Ceilings (npc_movement.js):_*
    - `findNextStepBFS` (line 1400): `maxRadius > 36 ? 1800 : 1400` (`_findNextStepBFSPass` line `1295` further caps A* at `maxRadius > 36 ? 1800 : 960`!).
    - `findNearestReachableStorage` (`line 876`), `findNearestReachableTile` (`line 1423`), and `findNearestWaterTile` (`line 1805`): `maxRadius > 32 ? Math.min(2600, qx.length) : 1400`.
    - `stepExitIndoorsFirst` (`line 1644`): `head < 520` (fine — local indoor escape).
    - **Impact on bigger maps:** Local searches (`radius 16–28`) stay fast and well within `1400`, **but** cross-valley trips (exiles sprinting to map edge, Watchman dispatch across neighborhoods, civic Gaol/Mead Hall hauling at `maxRadius = 52–60`) will hit the `1800`/`2600` ceiling on a `> 96`-wide map and fail paths unless scaled slightly (e.g., `2400–3200` for `maxRadius > 40`, while keeping routine `<= 32` searches tight at `1200–1400` for FPS!).
2. **Map Generation & Ecological Caps:**
    - **River (world.js:1037–1044):** Dynamically uses `this.h * (0.35 + Math.random() * 0.3)` and loops `x < this.w` — scales cleanly! _(Note: `npc_crime.js:1014` has a fallback `world.riverY ? ... : 21`, harmless when `riverY` exists.)_
    - **Initial Resource Clusters (world.js:1046–1048):** **Hardcoded** `scatterClusters(T.TREE, 16, 18)`, `scatterClusters(T.BERRY_BUSH, 10, 6)`, `scatterClusters(T.STONE_NODE, 9, 7)`! On a 2.5×–3× larger map, those fixed counts will leave the valley very sparse unless scaled proportionally to area (e.g. `areaScale = (w * h) / (64 * 42)`).
    - **Ecological Caps (config.js:31–32, world.js:8674, npc.js:3348):**
        - `MAX_BUSHES: 110`, `MAX_TREES: 420` (fixed — should scale with `areaScale`).
        - Deforestation sapling recovery in `world.js:8674` triggers at `treeCount < 90` (`< 20` / `< 50` boost), and `Grove Tender` / `Gravetender` logging checks `world.stats.treeCount > 60` (`npc.js`). Scaling those thresholds with `areaScale` keeps forest density balanced.
    - **Cobble Road Cap (npc_estates.js:3587):** Hardcoded `(world.stats.cobbleRoads || 0) >= 95` — on a larger multi-neighborhood map, bump to `~180–220` so trade roads can actually connect districts.
    - **Initial Spawn Spread (main.js:1203–1204):** Currently spawns Day-1 founders across the **entire** `GRID_W × GRID_H` (`Math.random() * cfg.GRID_W`)! On a 2.5×–3× larger map, spawning 14 founders randomly across `100×64` will scatter them too far apart to form an initial camp; Day-1 founders should spawn within a central valley band (e.g., middle `40–50%` of `w × h`) so the village nuclei emerge organically and expand outward into true wilderness fringes.
3. **Outcast Buffers & Valley-Wide Scans:**
    - **Outcast buffers (`16` town avoid in `npc_movement.js:886,1434`, `22` hermit cabin in `npc.js:2928`):** Actually **benefit** hugely from a bigger map — on `64×42`, `22` tiles from town almost touches the map border, whereas on `96×64` or `108×68` Outcasts finally get genuine wilderness space (`22–35` tiles from town) for hermit camps and stealth approaches!
    - **Full-Grid Per-Tick Scans (`world.step()`):** `world.step()` runs thermodynamics (`heatDelta`), `snowGrid`, moisture/decay, and stat tallies over all `w × h` cells **every simulation tick**, and `bakeTerrainCache()` iterates all `w × h` cells every `20` ticks (or when dirty), plus `evaluateCommunalStorageNeed` and `recalculateRooms`/`recalculateLightGrid` scan `w × h` on demand. That per-tick `O(w × h)` cellular automata loop is the **#1 CPU bottleneck at `10x` fast-forward**!

---

## **4. Recommended `GRID_W × GRID_H` Options & Camera Setup**

|Option|Grid (`W × H`)|Cells (Area vs. `64×42`)|Canvas Px (`16px` tile)|Aspect Ratio|`10x` Fast-Forward FPS Profile|Verdict|
|---|---|---|---|---|---|---|
|**Current**|`64 × 42`|`2,688` (`1.0×`)|`1024 × 672`|`1.52:1`|Locked `144 FPS`|Cramped once 12+ estates + Mead Hall + Gaol + Cemetery exist|
|**Option A (Sweet Spot — Recommended)**|**`96 × 60`** _(or `96 × 64`)_|**`5,760`** (`2.14×`) / `6,144` (`2.29×`)|**`1536 × 960`** / `1536 × 1024`|**`1.60:1`** / `1.50:1`|**Very safe `120–144 FPS` even at `10x`!** (`~2.1×` cell loop, `< 1.6 MP` cache canvases)|Best balance: 2×+ breathing room for distinct clan neighborhoods, civic square, and wilderness fringes with minimal CPU/VRAM hit|
|**Option B (Ultrawide Grand Valley)**|**`112 × 68`**|**`7,616`** (`2.83×`)|**`1792 × 1088`**|**`1.65:1`**|**~`100–144 FPS`** at `10x` (may dip near `90–110 FPS` during heavy Winter blizzards + full snow/fire ticks with `36+` NPCs)|Great for ultrawide monitors & sprawling multi-clan maps; still under `2 MP` per offscreen canvas|
|**Option C (Massive 4×)**|`128 × 84`|`10,752` (`4.0×`)|`2048 × 1344`|`1.52:1`|**Risky at `10x`:** `4×` `world.step()` cellular automata + `2.75 MP` `terrainCacheCanvas`/`lightCanvas` redraws every `20` ticks|Diminishing returns unless `MAX_POP` is also doubled and `world.step()` is staggered/chunked|

### **Recommended Camera & Crispness Setup (for Option A `96 × 60` or Option B `112 × 68`)**

- **Keep `TILE_SIZE = 16`** so every pre-baked sprite, 16-mask wall, snow LUT, and pawn stays pixel-crisp with zero art rework.
- **Keep `minZoom = 1.0`** (full valley overview when zoomed all the way out), raise **`maxZoom = 4.5`** (since `1.0x` now shows `2.1×–2.8×` more tiles, raising `maxZoom` from `3.5` to `4.5` preserves the exact same close-up pawn detail as before!).
- **Start new runs at a comfortable `defaultZoom = 1.5x` (or `1.6x`) centered on the founding village** (instead of `1.0x` zoomed all the way out), while keeping `Reset View` (`Home` / `0`) toggling cleanly back to `1.0x` full-valley overview (and `Follow NPC` zooming to `2.6x–3.0x`).
- **Update `#sim-canvas` in style.css** to use CSS custom properties (`--grid-w`, `--grid-h` set from `Sim.CONFIG` at boot in `main.js`) so the canvas aspect ratio never gets out of sync with `GRID_W / GRID_H` again.

If you'd like to proceed with **Option A (`96 × 60`)** or **Option B (`112 × 68`)** — and let me know whether you want `MAX_POP` kept at `36` or bumped slightly (e.g., `44–48`) — I can implement the full expansion cleanly!