// src/renderer_sprites.js — Pre-baked 16x16 Pixel-Art Prop & Auto-Tiling Fence Sprite Cache
window.Sim = window.Sim || {};

(() => {
  Sim.initRendererSprites = function initRendererSprites(App, state) {
    const { cfg, canvas } = App;

  // v2.1.3 Pre-baked 16x16 sub-tile pixel-art prop sprite cache (zero per-frame GC / ~0ms drawImage blits)
  const _propSpriteCache = Object.create(null);
  let _propSpritesBaked = false;
  let _propSpriteSize = 0;

  const FENCE_SPRITE_KEYS = [
    'decor_fence_0',  'decor_fence_1',  'decor_fence_2',  'decor_fence_3',
    'decor_fence_4',  'decor_fence_5',  'decor_fence_6',  'decor_fence_7',
    'decor_fence_8',  'decor_fence_9',  'decor_fence_10', 'decor_fence_11',
    'decor_fence_12', 'decor_fence_13', 'decor_fence_14', 'decor_fence_15'
  ];

  // O(1) 4-bit cardinal neighbor mask for Timber Fence & Timber Gate snapping (N=1, E=2, S=4, W=8)
  function getTimberFenceMask(world, x, y, ignoreX = -1, ignoreY = -1) {
    if (!world || !world.grid) return 0;
    const T = cfg && cfg.TILES;
    const fenceType = T && T.DECOR_FENCE;
    const gateType = T && T.WOOD_GATE;
    if (!fenceType && !gateType) return 0;
    const matches = (nt) => Boolean(nt && (nt.type === fenceType || (gateType && nt.type === gateType)));
    const W = world.w;
    const H = world.h;
    let mask = 0;
    if (y > 0 && !(x === ignoreX && y - 1 === ignoreY)) {
      if (matches(world.grid[y - 1] && world.grid[y - 1][x])) mask |= 1;
    }
    if (x + 1 < W && !(x + 1 === ignoreX && y === ignoreY)) {
      if (matches(world.grid[y] && world.grid[y][x + 1])) mask |= 2;
    }
    if (y + 1 < H && !(x === ignoreX && y + 1 === ignoreY)) {
      if (matches(world.grid[y + 1] && world.grid[y + 1][x])) mask |= 4;
    }
    if (x > 0 && !(x - 1 === ignoreX && y === ignoreY)) {
      if (matches(world.grid[y] && world.grid[y][x - 1])) mask |= 8;
    }
    return mask;
  }

  const PROP_SPRITE_KEYS = [
    // Civic player placeables
    'flower_trough', 'carved_lantern', 'founders_statue', 'dice_table',
    'bard_stage_l', 'bard_stage_r', 'archery_butt', 'pillory', 'arena_post',
    // v3.3.0: Civic Plaza Structures & Expanded Entertainment Props
    'town_well', 'market_stall', 'notice_board',
    'hnefatafl_table', 'story_firepit', 'sparring_dummy', 'quoits_pit', 'maypole', 'bowling_lane',
    'wood_gate_h', 'wood_gate_v', 'wood_gate_h_open', 'wood_gate_v_open',
    // v2.8.7 / v2.8.7a: Town Decor Pack (cosmetic, incl. 16 cardinal Timber Fence masks)
    'decor_lantern', 'decor_brazier', 'decor_banner_post',
    'decor_flower_bed_bloom', 'decor_flower_bed_autumn', 'decor_flower_bed_winter',
    'decor_hedge', 'decor_fountain', 'decor_bench', 'decor_fence',
    ...FENCE_SPRITE_KEYS,
    'decor_signpost', 'decor_barrel_cluster',
    // Static seasonal holiday decor
    'spring_egg_basket', 'spring_blossom_planter',
    'summer_paper_lantern',
    'autumn_jackolantern', 'autumn_scarecrow', 'autumn_skull_lantern',
    'winter_door_wreath', 'winter_garland_post', 'winter_yule_tree',
    // Breeze-sway seasonal decor (3 pre-baked frames: sway -1, 0, +1)
    'spring_bunting_post_0', 'spring_bunting_post_1', 'spring_bunting_post_2',
    'summer_fair_pennant_0', 'summer_fair_pennant_1', 'summer_fair_pennant_2',
    // v2.8.12: 20-piece Living Town Maturity ambient clutter (+3 seasonal variants)
    'amb_clothesline', 'amb_rain_barrel', 'amb_chopping_block', 'amb_stepping_stones',
    'amb_clay_pots', 'amb_wash_tub', 'amb_kitchen_garden', 'amb_kitchen_garden_winter',
    'amb_porch_stool', 'amb_birdhouse_post', 'amb_firewood_rack',
    'amb_coiled_nets', 'amb_moored_rowboat', 'amb_coal_sacks', 'amb_quench_trough', 'amb_hay_bale',
    'amb_ale_kegs', 'amb_hitching_post', 'amb_notice_post', 'amb_milestone',
    'amb_wildflower_clump', 'amb_wildflower_clump_autumn', 'amb_wildflower_clump_winter',
    'int_corner_lantern', 'int_corner_signpost',
    // Visual Overhaul Pass 2: Pre-baked station sprites, shadows & crisp 1px dark outlines (single drawImage blit!)
    'st_seed_ledger', 'st_case_ledger', 'st_forge_ledger', 'st_alchemy_ledger',
    'st_morgue_slab', 'st_iron_ore', 'st_ironwood_tree', 'st_granite_node',
    'st_anvil', 'st_alembic', 'st_brewing_vat', 'st_bloomery_cold', 'st_bloomery_hot',
    'st_shadow_prop_md', 'st_shadow_prop_sm',
    'st_outline_crate', 'st_outline_hearth', 'st_outline_granary'
  ];

  function paintPixelProp(c, kind, ox, oy) {
    const p = (x, y, w, h, col) => {
      c.fillStyle = col;
      c.fillRect(ox + x, oy + y, w, h);
    };

    // Visual Overhaul Pass 1: Soft elliptical ground shadows baked into prop sprite cache (zero per-frame cost)
    const sd = (cx, cy, rx, ry, alpha = 0.34) => {
      if (typeof c.ellipse === 'function') {
        c.fillStyle = 'rgba(0,0,0,' + (alpha * 0.48).toFixed(2) + ')';
        c.beginPath();
        c.ellipse(ox + cx + 0.5, oy + cy + 0.4, rx + 1.0, ry + 0.7, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = 'rgba(0,0,0,' + alpha.toFixed(2) + ')';
        c.beginPath();
        c.ellipse(ox + cx, oy + cy, rx, ry, 0, 0, Math.PI * 2);
        c.fill();
      } else {
        c.fillStyle = 'rgba(0,0,0,' + alpha.toFixed(2) + ')';
        c.fillRect(ox + cx - rx, oy + cy - Math.max(1, ry * 0.6), rx * 2, Math.max(2, ry * 1.2));
      }
    };

    // --- SPRING (Vernal Bloom) ---
    if (kind === 'spring_blossom_planter' || kind === 'flower_trough') {
      const isPlayer = kind === 'flower_trough';
      // Ground contact shadow
      sd(8, 13.8, 6.8, 1.8, 0.34);
      // Tapered wooden planter outer contour
      p(1, 8, 14, 1, '#1e120a');
      p(1, 9, 14, 3, '#1e120a');
      p(2, 12, 12, 2, '#1e120a');
      // Rim lip highlight + warm timber body + horizontal plank seam
      p(2, 8, 12, 1, '#b45309');
      p(2, 9, 12, 1, '#92400e');
      p(2, 10, 12, 1, '#451a03');
      p(3, 11, 10, 2, '#78350f');
      p(3, 12, 10, 1, '#5c280b');
      // Specular rim highlight (top-left)
      p(2, 8, 4, 1, '#d97706');
      // Iron corner bands + rivets (gold studs on player Flower Trough)
      p(2, 9, 1, 3, '#334155');
      p(13, 9, 1, 3, '#334155');
      p(2, 9, 1, 1, isPlayer ? '#fbbf24' : '#94a3b8');
      p(13, 9, 1, 1, isPlayer ? '#fbbf24' : '#94a3b8');
      p(2, 11, 1, 1, '#64748b');
      p(13, 11, 1, 1, '#64748b');
      if (isPlayer) { p(7, 9, 2, 1, '#f59e0b'); p(7, 10, 2, 1, '#92400e'); }
      // Layered two-tone green foliage bed + dark leaf edge
      p(2, 5, 12, 3, '#14532d');
      p(2, 6, 12, 2, '#15803d');
      p(3, 4, 10, 2, '#15803d');
      p(3, 5, 2, 1, '#4ade80');
      p(6, 4, 2, 1, '#22c55e');
      p(9, 5, 2, 1, '#4ade80');
      p(12, 6, 1, 1, '#4ade80');
      p(4, 7, 2, 1, '#22c55e');
      // 5 distinct cross-petal blossoms (2x2/3x3) with bright contrasting centers
      // Rose pink (left)
      p(3, 3, 1, 1, '#f472b6'); p(2, 4, 3, 1, '#ec4899'); p(3, 5, 1, 1, '#f472b6'); p(3, 4, 1, 1, '#fef08a');
      // Buttercup gold (center-left)
      p(6, 2, 1, 1, '#facc15'); p(5, 3, 3, 1, '#eab308'); p(6, 4, 1, 1, '#facc15'); p(6, 3, 1, 1, '#fffbeb');
      // Soft lavender (right)
      p(11, 3, 1, 1, '#c084fc'); p(10, 4, 3, 1, '#a855f7'); p(11, 5, 1, 1, '#c084fc'); p(11, 4, 1, 1, '#ffffff');
      // Coral bud (center-bottom)
      p(7, 5, 2, 2, '#fb7185'); p(8, 5, 1, 1, '#fecdd3'); p(7, 6, 1, 1, '#e11d48');
      // Sky/white mini bloom (far right)
      p(12, 5, 2, 2, '#e0f2fe'); p(13, 5, 1, 1, '#7dd3fc'); p(12, 6, 1, 1, '#fef08a');
      return;
    }

    if (kind.startsWith('spring_bunting_post_')) {
      const sway = parseInt(kind.slice(-1), 10) - 1; // -1, 0, +1
      // Ground shadow
      p(4, 13, 8, 2, 'rgba(0,0,0,0.35)');
      // Base plinth contour & stone/wood foot
      p(5, 12, 6, 2, '#1e120a');
      p(6, 12, 4, 1, '#64748b');
      p(6, 12, 2, 1, '#94a3b8');
      // Contoured tapered timber post + left highlight
      p(6, 4, 4, 8, '#1e120a');
      p(7, 4, 2, 8, '#78350f');
      p(7, 4, 1, 8, '#b45309');
      // Carved golden finial knob at crown
      p(6, 1, 4, 3, '#451a03');
      p(7, 1, 2, 2, '#eab308');
      p(7, 1, 1, 1, '#fef9c3');
      // Collar ring holding draped ribbons
      p(5, 4, 6, 1, '#451a03');
      p(6, 4, 4, 1, '#d97706');
      // Draped hanging pastel streamers cascading downward & outward with gentle sway!
      // Rose-pink (left outer)
      p(4, 5, 2, 1, '#be185d'); p(4, 5, 1, 1, '#f9a8d4');
      p(3 + (sway > 0 ? 1 : 0), 6, 2, 2, '#f472b6');
      p(3 + (sway > 0 ? 1 : 0), 6, 1, 1, '#fbcfe8');
      p(2 + sway, 8, 2, 2, '#ec4899');
      p(2 + sway, 10, 1, 2, '#f9a8d4');
      // Butter-yellow (left inner)
      p(5, 5, 2, 1, '#ca8a04');
      p(5 + (sway > 0 ? 1 : 0), 6, 1, 2, '#facc15');
      p(4 + sway, 8, 2, 2, '#fde047');
      p(5 + sway, 10, 1, 1, '#fef9c3');
      // Sky-blue (right inner)
      p(9, 5, 2, 1, '#0284c7');
      p(10 + (sway < 0 ? -1 : 0), 6, 1, 2, '#38bdf8');
      p(10 + sway, 8, 2, 2, '#7dd3fc');
      p(11 + sway, 10, 1, 1, '#e0f2fe');
      // Soft-lilac (right outer)
      p(10, 5, 2, 1, '#7e22ce'); p(11, 5, 1, 1, '#e9d5ff');
      p(11 + (sway < 0 ? -1 : 0), 6, 2, 2, '#c084fc');
      p(12 + sway, 8, 2, 2, '#a855f7');
      p(13 + sway, 10, 1, 2, '#d8b4fe');
      return;
    }

    if (kind === 'spring_egg_basket') {
      // Ground shadow
      p(2, 13, 12, 2, 'rgba(0,0,0,0.36)');
      // Arched wicker handle looping high over the basket (contour + bright honey weave!)
      p(4, 2, 8, 1, '#3b1d0a');
      p(3, 3, 2, 2, '#3b1d0a'); p(11, 3, 2, 2, '#3b1d0a');
      p(2, 5, 2, 3, '#3b1d0a'); p(12, 5, 2, 3, '#3b1d0a');
      p(5, 2, 6, 1, '#f59e0b'); p(6, 2, 3, 1, '#fde68a');
      p(4, 3, 1, 2, '#d97706'); p(11, 3, 1, 2, '#d97706');
      p(3, 5, 1, 3, '#f59e0b'); p(12, 5, 1, 3, '#b45309');
      // Basket dark contour & tapered body
      p(2, 8, 12, 5, '#3b1d0a');
      p(3, 13, 10, 1, '#3b1d0a');
      // Bright spring-green straw lining peeking above rim
      p(3, 7, 10, 2, '#16a34a');
      p(4, 6, 8, 1, '#4ade80');
      p(3, 7, 2, 1, '#86efac'); p(11, 7, 2, 1, '#86efac');
      // 4 distinct pastel oval eggs with 1px white/pastel speckle highlights
      // Pink egg
      p(3, 5, 2, 3, '#ec4899'); p(3, 5, 1, 1, '#fbcfe8');
      // Robin-blue egg
      p(6, 4, 2, 4, '#38bdf8'); p(6, 4, 1, 1, '#e0f2fe'); p(7, 6, 1, 1, '#0284c7');
      // Lemon-yellow egg
      p(9, 5, 2, 3, '#fde047'); p(9, 5, 1, 1, '#ffffff');
      // Lilac egg
      p(11, 6, 2, 2, '#c084fc'); p(11, 6, 1, 1, '#f3e8ff');
      // Bright honey-ochre & tan rim + checkerboard weave (readable at dusk!)
      p(2, 8, 12, 1, '#fbbf24'); p(2, 8, 5, 1, '#fde68a');
      for (let ry = 9; ry <= 12; ry++) {
        for (let rx = 3; rx <= 12; rx++) {
          const checker = ((rx + ry) & 1) === 0;
          const col = ry === 12
            ? (checker ? '#92400e' : '#78350f')
            : (checker ? '#f59e0b' : '#b45309');
          p(rx, ry, 1, 1, col);
        }
      }
      // Subtle rim shadow under top braid
      p(3, 9, 10, 1, 'rgba(59,29,10,0.32)');
      return;
    }

    // --- SUMMER (Midsummer Fair) ---
    if (kind === 'summer_paper_lantern') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.36)');
      // Crook timber post + contour
      p(4, 2, 3, 12, '#1e120a');
      p(5, 2, 1, 12, '#78350f'); p(5, 2, 1, 5, '#b45309');
      p(4, 12, 3, 2, '#334155');
      // Cross arm + cord
      p(5, 2, 7, 2, '#1e120a');
      p(5, 2, 6, 1, '#92400e');
      p(10, 4, 1, 1, '#cbd5e1');
      // Rounded crimson-and-gold paper lantern
      p(8, 5, 5, 6, '#450a0a');
      p(7, 6, 7, 4, '#450a0a');
      p(8, 6, 5, 4, '#dc2626');
      p(9, 5, 3, 6, '#ef4444');
      // Ribs + warm glowing inner core
      p(8, 6, 1, 4, '#991b1b'); p(12, 6, 1, 4, '#991b1b');
      p(9, 7, 3, 2, '#fef08a'); p(10, 7, 1, 2, '#fffbeb');
      // Black lacquer top/bottom caps + gold bands
      p(8, 5, 5, 1, '#0f172a'); p(9, 5, 3, 1, '#fbbf24');
      p(8, 10, 5, 1, '#0f172a'); p(9, 10, 3, 1, '#fbbf24');
      // Hanging gold tassel
      p(10, 11, 1, 2, '#f59e0b'); p(10, 13, 1, 1, '#fef08a');
      return;
    }

    if (kind.startsWith('summer_fair_pennant_')) {
      const sway = parseInt(kind.slice(-1), 10) - 1;
      p(3, 13, 7, 2, 'rgba(0,0,0,0.34)');
      // Base + contoured pole + gold spearhead finial
      p(4, 12, 4, 2, '#1e120a'); p(5, 12, 2, 1, '#64748b');
      p(5, 2, 2, 10, '#1e120a'); p(5, 2, 1, 10, '#92400e'); p(6, 2, 1, 10, '#5c280b');
      p(5, 0, 2, 2, '#eab308'); p(5, 0, 1, 1, '#fef9c3');
      // Triangular striped waving fairground pennant
      const tipY = 5 + sway;
      p(7, 2, 7, 1, '#0f172a');
      p(7, 3, 6, 1, '#dc2626'); p(7, 2, 5, 1, '#ef4444');
      p(7, 4, 6 + (sway > 0 ? 1 : 0), 1, '#fef08a'); p(7, 4, 3, 1, '#ffffff');
      p(7, 5, 5 + (sway !== 0 ? 1 : 0), 1, '#0284c7'); p(8, 5, 3, 1, '#38bdf8');
      p(7, 6, 4, 1, '#dc2626');
      p(7, 7, 2, 1, '#0f172a');
      p(13 + (sway > 0 ? 1 : 0), tipY - 1, 2, 1, '#fbbf24');
      p(12 + (sway > 0 ? 1 : 0), tipY, 2, 1, '#ef4444');
      return;
    }

    // --- AUTUMN (Harvest Eve) ---
    if (kind === 'autumn_jackolantern') {
      p(3, 13, 10, 2, 'rgba(0,0,0,0.38)');
      // Curled green stem + leaf
      p(7, 2, 2, 3, '#052e16'); p(7, 2, 1, 2, '#22c55e'); p(8, 3, 1, 1, '#15803d');
      p(9, 3, 2, 1, '#4ade80');
      // Rounded ribbed pumpkin silhouette
      p(3, 6, 10, 7, '#431407'); p(4, 5, 8, 9, '#431407');
      p(4, 6, 8, 6, '#c2410c');
      p(5, 6, 6, 6, '#ea580c');
      p(4, 7, 2, 4, '#f97316'); p(10, 7, 2, 4, '#f97316');
      p(7, 6, 2, 6, '#f97316'); p(6, 5, 2, 1, '#fb923c');
      // Glowing carved eyes, nose notch & jagged grin
      p(5, 7, 2, 2, '#fef08a'); p(5, 7, 1, 1, '#fffbeb');
      p(9, 7, 2, 2, '#fef08a'); p(9, 7, 1, 1, '#fffbeb');
      p(7, 9, 2, 1, '#fde047');
      p(5, 10, 6, 1, '#facc15');
      p(6, 11, 1, 1, '#fef08a'); p(9, 11, 1, 1, '#fef08a'); p(7, 10, 2, 1, '#fffbeb');
      return;
    }

    if (kind === 'autumn_scarecrow') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.36)');
      // Crossed wood pole contour & fill
      p(6, 5, 4, 9, '#1e120a'); p(7, 5, 2, 9, '#78350f');
      p(2, 6, 12, 2, '#1e120a'); p(3, 6, 10, 1, '#92400e');
      // Straw cuffs poking out of sleeves
      p(1, 6, 2, 2, '#ca8a04'); p(1, 6, 1, 1, '#fde047');
      p(13, 6, 2, 2, '#ca8a04'); p(14, 6, 1, 1, '#fde047');
      // Patched autumn tunic + green patch + rope belt
      p(5, 6, 6, 5, '#431407');
      p(5, 6, 6, 4, '#c2410c');
      p(3, 6, 10, 1, '#ea580c');
      p(8, 8, 2, 2, '#15803d'); // cloth patch
      p(5, 10, 6, 1, '#eab308'); // rope belt
      // Straw tuft at hem
      p(6, 11, 1, 1, '#fde047'); p(9, 11, 1, 1, '#fde047');
      // Burlap head + dark button eyes
      p(6, 3, 4, 3, '#451a03');
      p(6, 3, 4, 3, '#fde68a');
      p(7, 4, 1, 1, '#1e120a'); p(9, 4, 1, 1, '#1e120a');
      // Wide-brimmed pointed hat + gold band
      p(4, 2, 8, 1, '#1e120a'); p(5, 2, 6, 1, '#78350f');
      p(6, 0, 4, 2, '#451a03'); p(6, 1, 4, 1, '#d97706');
      p(7, 0, 2, 1, '#78350f');
      return;
    }

    if (kind === 'autumn_skull_lantern') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.38)');
      // Wrought-iron shepherd's hook post
      p(4, 2, 2, 12, '#0f172a'); p(4, 2, 1, 12, '#475569');
      p(4, 12, 3, 2, '#1e293b');
      p(5, 1, 7, 2, '#0f172a'); p(5, 1, 6, 1, '#64748b');
      p(10, 3, 1, 2, '#94a3b8');
      // Iron cage frame
      p(7, 5, 7, 6, '#0f172a');
      p(7, 5, 7, 1, '#475569'); p(7, 10, 7, 1, '#475569');
      // Ivory pixel skull inside cage
      p(8, 6, 5, 3, '#cbd5e1');
      p(9, 6, 3, 2, '#f1f5f9'); p(9, 6, 1, 1, '#ffffff');
      p(9, 9, 3, 1, '#e2e8f0');
      // Eerie amber/green glowing eye sockets + nose
      p(9, 7, 1, 1, '#84cc16'); p(11, 7, 1, 1, '#fde047');
      p(10, 8, 1, 1, '#334155');
      // Tiny iron base glow accent
      p(10, 10, 1, 1, '#f97316');
      return;
    }

    // --- WINTER (Yule & Wintertide) ---
    if (kind === 'winter_door_wreath') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.36)');
      // Display stake behind wreath
      p(6, 9, 4, 5, '#1e120a'); p(7, 9, 2, 5, '#78350f');
      // Circular layered evergreen pine ring (open center hole!)
      p(4, 3, 8, 8, '#052e16');
      p(3, 4, 10, 6, '#052e16');
      p(4, 4, 8, 6, '#14532d');
      p(5, 3, 6, 8, '#14532d');
      p(5, 4, 2, 1, '#22c55e'); p(9, 4, 2, 1, '#22c55e');
      p(4, 6, 1, 2, '#22c55e'); p(11, 6, 1, 2, '#16a34a');
      p(5, 9, 2, 1, '#16a34a');
      // Open wreath hole
      p(6, 5, 4, 4, '#0f172a');
      p(7, 6, 2, 2, '#1e293b');
      // Bright holly berries
      p(5, 4, 1, 1, '#ef4444'); p(4, 7, 1, 1, '#fca5a5');
      p(10, 5, 1, 1, '#ef4444'); p(10, 8, 1, 1, '#ef4444');
      // Crimson bottom bow + twin tails
      p(6, 9, 4, 2, '#991b1b');
      p(6, 9, 1, 1, '#ef4444'); p(9, 9, 1, 1, '#ef4444');
      p(7, 9, 2, 1, '#fca5a5');
      p(6, 11, 1, 2, '#dc2626'); p(9, 11, 1, 2, '#dc2626');
      return;
    }

    if (kind === 'winter_garland_post') {
      p(4, 13, 8, 2, 'rgba(0,0,0,0.36)');
      // Base + contoured post
      p(5, 12, 6, 2, '#1e120a'); p(6, 12, 4, 1, '#64748b');
      p(6, 2, 4, 10, '#1e120a'); p(7, 2, 2, 10, '#78350f'); p(7, 2, 1, 10, '#92400e');
      // Snow cap on crown
      p(5, 1, 6, 2, '#cbd5e1'); p(6, 1, 4, 1, '#ffffff');
      // Spiraling pine garland wrap
      p(5, 4, 6, 2, '#052e16'); p(6, 4, 5, 1, '#16a34a'); p(5, 5, 3, 1, '#14532d');
      p(5, 7, 6, 2, '#052e16'); p(5, 7, 5, 1, '#16a34a'); p(8, 8, 3, 1, '#14532d');
      p(6, 10, 4, 1, '#15803d');
      // Warm glowing fairy-light pixels
      p(6, 4, 1, 1, '#fef08a'); p(10, 5, 1, 1, '#ef4444');
      p(5, 7, 1, 1, '#38bdf8'); p(9, 7, 1, 1, '#f59e0b');
      p(7, 10, 1, 1, '#fef08a'); p(9, 10, 1, 1, '#ef4444');
      return;
    }

    if (kind === 'winter_yule_tree') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.42)');
      // Bark trunk
      p(6, 11, 4, 3, '#1e120a'); p(7, 11, 2, 3, '#78350f'); p(7, 11, 1, 3, '#92400e');
      // Tier 3 (bottom wide pine bough + snow tips)
      p(1, 9, 14, 3, '#052e16'); p(2, 8, 12, 4, '#14532d'); p(3, 8, 10, 3, '#166534');
      p(2, 10, 2, 1, '#e2e8f0'); p(12, 10, 2, 1, '#f1f5f9'); p(7, 11, 2, 1, '#e2e8f0');
      // Tier 2 (middle bough + snow tips)
      p(3, 6, 10, 3, '#052e16'); p(4, 5, 8, 4, '#14532d'); p(4, 6, 8, 2, '#166534');
      p(3, 7, 2, 1, '#f1f5f9'); p(11, 7, 2, 1, '#e2e8f0'); p(5, 5, 2, 1, '#22c55e');
      // Tier 1 (upper crown + frosted tips)
      p(5, 3, 6, 3, '#052e16'); p(6, 2, 4, 4, '#15803d'); p(6, 3, 3, 2, '#22c55e');
      p(5, 4, 1, 1, '#ffffff'); p(10, 4, 1, 1, '#f1f5f9');
      // Multi-color Yule ornaments
      p(4, 9, 1, 1, '#ef4444'); p(7, 9, 1, 1, '#fef08a'); p(11, 9, 1, 1, '#38bdf8');
      p(5, 7, 1, 1, '#facc15'); p(9, 7, 1, 1, '#ef4444'); p(7, 6, 1, 1, '#c084fc');
      p(7, 4, 1, 1, '#fef08a'); p(8, 5, 1, 1, '#38bdf8');
      // Glowing 3x3 cross-shaped gold star topper
      p(7, 0, 2, 3, '#eab308'); p(6, 1, 4, 1, '#eab308');
      p(7, 1, 2, 1, '#fef9c3'); p(7, 0, 1, 1, '#ffffff');
      return;
    }

    // --- PLAYER CIVIC PLACEABLES ---
    if (kind === 'carved_lantern') {
      sd(8, 13.8, 4.2, 1.5, 0.36);
      // Stepped stone/iron plinth
      p(4, 12, 8, 2, '#0f172a'); p(5, 12, 6, 1, '#475569'); p(5, 12, 3, 1, '#64748b');
      p(5, 11, 6, 1, '#334155');
      // Fluted iron post with specular edge
      p(6, 5, 4, 6, '#0f172a'); p(7, 5, 2, 6, '#334155'); p(7, 5, 1, 6, '#64748b');
      // Scrolled bracket cap + sloped roof
      p(4, 5, 8, 1, '#0f172a'); p(5, 5, 6, 1, '#475569');
      p(5, 1, 6, 1, '#0f172a'); p(6, 0, 4, 1, '#334155');
      // Glass-paned hexagonal lantern housing + warm glowing core + mullions
      p(4, 2, 8, 3, '#0f172a');
      p(5, 2, 6, 3, '#f59e0b');
      p(6, 2, 4, 3, '#fde047');
      p(7, 2, 2, 2, '#fffbeb');
      p(6, 2, 1, 3, '#334155'); p(9, 2, 1, 3, '#334155');
      return;
    }

    if (kind === 'founders_statue') {
      sd(8, 13.8, 6.6, 1.9, 0.40);
      // 2-tier beveled granite pedestal + engraved bronze plaque
      p(2, 11, 12, 3, '#0f172a'); p(3, 11, 10, 2, '#475569'); p(3, 11, 6, 1, '#64748b');
      p(3, 9, 10, 2, '#0f172a'); p(4, 9, 8, 2, '#64748b'); p(4, 9, 4, 1, '#94a3b8');
      p(6, 10, 4, 1, '#fbbf24');
      // Cloaked founder figure silhouette (contour + stone-marble 3-tone shading)
      p(4, 4, 8, 5, '#1e293b'); p(5, 1, 6, 4, '#1e293b');
      p(5, 4, 6, 5, '#cbd5e1'); p(6, 4, 4, 4, '#e2e8f0');
      // Hood & sculpted head
      p(6, 1, 4, 3, '#cbd5e1'); p(6, 1, 2, 2, '#f8fafc');
      p(7, 2, 2, 1, '#475569');
      // Bronze kite shield on left
      p(3, 5, 3, 4, '#451a03'); p(4, 5, 2, 3, '#b45309'); p(4, 6, 1, 1, '#fbbf24');
      // Raised golden lantern/staff on right
      p(11, 2, 1, 7, '#78350f');
      p(10, 1, 3, 2, '#eab308'); p(11, 1, 1, 1, '#fef9c3');
      return;
    }

    if (kind === 'dice_table') {
      sd(8, 13.6, 6.8, 1.9, 0.36);
      // Table legs + contour
      p(2, 10, 2, 4, '#1e120a'); p(12, 10, 2, 4, '#1e120a');
      p(3, 11, 1, 2, '#78350f'); p(12, 11, 1, 2, '#78350f');
      // Contoured rounded oak tabletop
      p(1, 4, 14, 7, '#1e120a'); p(2, 3, 12, 9, '#1e120a');
      p(2, 4, 12, 6, '#92400e'); p(2, 4, 12, 1, '#b45309');
      p(2, 9, 12, 2, '#5c280b');
      // Emerald felt gaming mat
      p(3, 5, 10, 4, '#052e16'); p(4, 5, 8, 4, '#166534'); p(4, 5, 5, 1, '#22c55e');
      // Two tiny white bone dice with 1px dark pips
      p(4, 6, 3, 3, '#0f172a'); p(4, 6, 2, 2, '#f8fafc'); p(4, 6, 1, 1, '#0f172a');
      p(8, 7, 2, 2, '#f8fafc'); p(9, 8, 1, 1, '#0f172a');
      // Tiny amber ale mug + brass coins
      p(11, 5, 2, 3, '#d97706'); p(11, 5, 2, 1, '#fef9c3');
      p(10, 6, 1, 1, '#eab308'); p(6, 8, 1, 1, '#fbbf24');
      return;
    }

    if (kind === 'bard_stage_l' || kind === 'bard_stage_r') {
      const isLeft = kind === 'bard_stage_l';
      // Stage front shadow & contoured planked timber deck
      p(0, 14, 16, 2, 'rgba(0,0,0,0.34)');
      p(0, 2, 16, 12, '#1e120a');
      p(0, 2, 16, 8, '#92400e');
      // Plank seams & highlight edge
      p(0, 2, 16, 1, '#b45309');
      p(0, 5, 16, 1, '#5c280b');
      p(0, 8, 16, 1, '#5c280b');
      p(0, 3, 6, 1, '#d97706'); p(8, 6, 6, 1, '#a16207');
      // Scalloped crimson front curtain + gold fringe
      p(0, 10, 16, 3, '#7f1d1d');
      p(0, 10, 16, 1, '#fbbf24');
      p(1, 11, 3, 2, '#dc2626'); p(6, 11, 4, 2, '#dc2626'); p(12, 11, 3, 2, '#dc2626');
      p(2, 13, 1, 1, '#eab308'); p(8, 13, 1, 1, '#eab308'); p(13, 13, 1, 1, '#eab308');
      // Turned corner post with brass cap
      const px0 = isLeft ? 0 : 13;
      p(px0, 0, 3, 10, '#1e120a');
      p(px0 + 1, 1, 1, 8, '#78350f');
      p(px0 + 1, 0, 1, 1, '#fbbf24');
      // Warm footlight accent on front lip
      p(isLeft ? 12 : 3, 9, 2, 1, '#fef08a');
      if (isLeft) {
        // Miniature lute + music stand
        p(6, 4, 4, 4, '#451a03'); p(7, 4, 3, 3, '#d97706'); p(8, 5, 1, 1, '#451a03');
        p(9, 2, 1, 3, '#78350f'); p(10, 2, 1, 1, '#fde68a');
        p(12, 4, 2, 3, '#334155'); p(12, 4, 2, 1, '#f8fafc');
      } else {
        // Mini banner accent on right corner post
        p(10, 3, 3, 4, '#1e293b'); p(10, 3, 3, 3, '#0284c7'); p(11, 4, 1, 1, '#fde047');
      }
      return;
    }

    if (kind === 'archery_butt') {
      sd(8, 13.8, 5.8, 1.8, 0.36);
      // Angled timber tripod easel legs
      p(3, 9, 2, 5, '#1e120a'); p(11, 9, 2, 5, '#1e120a');
      p(4, 10, 1, 3, '#78350f'); p(11, 10, 1, 3, '#78350f');
      p(7, 11, 2, 3, '#5c280b');
      // Rounded braided-straw target boss contour & fill
      p(3, 2, 10, 9, '#1e120a'); p(2, 3, 12, 7, '#1e120a');
      p(3, 3, 10, 7, '#d97706'); p(4, 2, 8, 9, '#eab308');
      // Concentric target rings: white -> sky -> crimson -> gold bullseye
      p(4, 4, 8, 5, '#f8fafc'); p(5, 3, 6, 7, '#f8fafc');
      p(5, 4, 6, 5, '#38bdf8');
      p(6, 5, 4, 3, '#ef4444');
      p(7, 6, 2, 1, '#fef08a');
      // Fletched arrow stuck into right edge
      p(10, 4, 4, 1, '#451a03'); p(11, 3, 3, 1, '#78350f');
      p(13, 2, 2, 2, '#f8fafc'); p(14, 2, 1, 1, '#ef4444');
      return;
    }

    if (kind === 'pillory') {
      sd(8, 13.8, 6.8, 1.9, 0.38);
      // Braced A-frame side posts + iron base bolts
      p(2, 3, 3, 11, '#1e120a'); p(11, 3, 3, 11, '#1e120a');
      p(3, 3, 1, 10, '#78350f'); p(12, 3, 1, 10, '#78350f');
      p(1, 11, 4, 2, '#451a03'); p(11, 11, 4, 2, '#451a03');
      p(2, 12, 1, 1, '#94a3b8'); p(13, 12, 1, 1, '#94a3b8');
      // Heavy hinged oak locking crossbeam
      p(1, 4, 14, 6, '#1e120a');
      p(1, 4, 14, 2, '#92400e'); p(1, 4, 14, 1, '#b45309');
      p(1, 6, 14, 1, '#451a03'); // horizontal split seam
      p(1, 7, 14, 2, '#78350f');
      // Iron hinge & latch
      p(1, 5, 1, 3, '#475569'); p(14, 5, 1, 3, '#475569');
      p(14, 6, 1, 1, '#cbd5e1');
      // Crisp dark arched neck cutout & flanking wrist cutouts
      p(6, 5, 4, 3, '#0f172a'); p(7, 4, 2, 4, '#0f172a');
      p(3, 5, 2, 2, '#0f172a'); p(11, 5, 2, 2, '#0f172a');
      return;
    }

    if (kind === 'arena_post') {
      // Sand base + shadow
      p(0, 0, 16, 16, '#b49463');
      p(3, 12, 10, 3, 'rgba(0,0,0,0.40)');
      // Thick contoured iron-banded corner post
      p(3, 2, 10, 12, '#1e120a');
      p(4, 3, 8, 10, '#78350f');
      p(4, 3, 3, 10, '#b45309');
      // Iron ring band + rope anchor knot
      p(4, 6, 8, 1, '#334155'); p(4, 10, 8, 1, '#334155');
      p(2, 5, 2, 2, '#e5d3a6'); p(12, 5, 2, 2, '#e5d3a6');
      // Beveled steel cap finial
      p(3, 1, 10, 2, '#0f172a'); p(4, 1, 8, 1, '#94a3b8'); p(4, 1, 3, 1, '#e2e8f0');
      return;
    }

    // --- v2.8.7: TOWN DECOR PACK (COSMETIC) ---
    if (kind === 'decor_lantern') {
      sd(8, 13.8, 3.6, 1.4, 0.34);
      p(5, 12, 6, 2, '#0f172a'); p(6, 12, 4, 1, '#475569');
      p(7, 5, 2, 7, '#1e293b'); p(7, 5, 1, 7, '#475569');
      p(6, 5, 4, 1, '#0f172a');
      p(5, 2, 6, 3, '#0f172a'); p(6, 2, 4, 3, '#64748b'); p(7, 2, 2, 3, '#94a3b8');
      p(6, 1, 4, 1, '#0f172a'); p(7, 0, 2, 1, '#334155');
      return;
    }

    if (kind === 'decor_brazier') {
      sd(8, 13.8, 5.8, 1.8, 0.38);
      p(4, 11, 8, 3, '#1e293b'); p(5, 11, 6, 2, '#475569'); p(5, 11, 3, 1, '#64748b');
      p(6, 8, 4, 3, '#334155'); p(6, 8, 2, 3, '#475569');
      p(2, 5, 12, 4, '#0f172a'); p(3, 6, 10, 2, '#475569'); p(3, 5, 10, 1, '#64748b');
      p(4, 5, 8, 2, '#1e120a'); p(5, 5, 6, 1, '#7c2d12');
      return;
    }

    if (kind === 'decor_banner_post') {
      sd(7.5, 13.8, 3.4, 1.3, 0.34);
      p(6, 12, 4, 2, '#1e120a'); p(7, 12, 2, 1, '#78350f');
      p(4, 1, 2, 12, '#1e120a'); p(5, 1, 1, 12, '#78350f');
      p(4, 0, 2, 1, '#eab308');
      p(5, 2, 7, 2, '#1e120a'); p(5, 2, 6, 1, '#92400e');
      return;
    }

    if (kind === 'decor_flower_bed_bloom' || kind === 'decor_flower_bed_autumn' || kind === 'decor_flower_bed_winter') {
      p(1, 13, 14, 2, 'rgba(0,0,0,0.22)');
      p(1, 5, 14, 9, '#2b1c11'); p(2, 6, 12, 7, '#451a03');
      p(2, 6, 12, 7, kind === 'decor_flower_bed_winter' ? '#334155' : (kind === 'decor_flower_bed_autumn' ? '#3f2e16' : '#14532d'));
      p(3, 7, 10, 5, kind === 'decor_flower_bed_winter' ? '#475569' : (kind === 'decor_flower_bed_autumn' ? '#4d3b1b' : '#15803d'));
      if (kind === 'decor_flower_bed_bloom') {
        p(3, 7, 2, 2, '#f472b6'); p(4, 7, 1, 1, '#fef08a');
        p(7, 6, 2, 2, '#fbbf24'); p(8, 6, 1, 1, '#fffbeb');
        p(11, 7, 2, 2, '#a78bfa'); p(11, 8, 1, 1, '#f8fafc');
        p(5, 10, 2, 2, '#fb7185'); p(10, 10, 2, 2, '#38bdf8');
        p(8, 10, 1, 1, '#4ade80');
      } else if (kind === 'decor_flower_bed_autumn') {
        p(3, 7, 2, 2, '#b45309'); p(7, 6, 2, 2, '#c2410c');
        p(11, 7, 2, 2, '#a16207'); p(5, 10, 2, 2, '#991b1b');
        p(10, 10, 2, 2, '#d97706'); p(8, 9, 1, 1, '#ca8a04');
      } else {
        p(2, 6, 12, 2, '#cbd5e1'); p(3, 6, 8, 1, '#f1f5f9');
        p(4, 9, 3, 2, '#94a3b8'); p(9, 10, 4, 2, '#cbd5e1');
        p(6, 7, 2, 1, '#64748b'); p(11, 8, 2, 1, '#e2e8f0');
      }
      p(1, 5, 14, 1, '#78350f'); p(1, 13, 14, 1, '#78350f');
      p(1, 5, 1, 9, '#5c280b'); p(14, 5, 1, 9, '#5c280b');
      return;
    }

    if (kind === 'decor_hedge') {
      sd(8, 13.4, 6.8, 2.0, 0.34);
      p(1, 4, 14, 10, '#0f2918');
      p(2, 5, 12, 8, '#14532d');
      p(2, 4, 12, 6, '#15803d');
      p(3, 4, 10, 3, '#16a34a');
      p(3, 5, 2, 1, '#4ade80'); p(7, 4, 3, 1, '#4ade80'); p(11, 6, 2, 1, '#22c55e');
      p(4, 8, 2, 1, '#22c55e'); p(9, 9, 2, 1, '#14532d');
      return;
    }

    if (kind === 'decor_fountain') {
      sd(8, 13.8, 7.0, 2.0, 0.38);
      p(2, 6, 12, 8, '#1e293b'); p(1, 8, 14, 5, '#1e293b');
      p(2, 8, 12, 4, '#64748b'); p(3, 7, 10, 5, '#94a3b8');
      p(3, 8, 10, 3, '#0284c7'); p(4, 8, 8, 2, '#0ea5e9');
      p(6, 5, 4, 5, '#475569'); p(7, 3, 2, 5, '#cbd5e1'); p(6, 5, 4, 1, '#94a3b8');
      p(7, 2, 2, 1, '#e0f2fe');
      return;
    }

    if (kind === 'decor_bench') {
      sd(8, 13.0, 6.0, 1.6, 0.34);
      p(3, 10, 2, 3, '#1e120a'); p(11, 10, 2, 3, '#1e120a');
      p(2, 7, 12, 4, '#1e120a');
      p(2, 7, 12, 1, '#b45309'); p(2, 8, 12, 2, '#92400e'); p(2, 10, 12, 1, '#5c280b');
      p(2, 4, 12, 2, '#1e120a'); p(3, 4, 10, 1, '#b45309'); p(3, 5, 10, 1, '#78350f');
      p(3, 6, 1, 2, '#451a03'); p(12, 6, 1, 2, '#451a03');
      return;
    }

    if (kind === 'decor_fence' || kind.indexOf('decor_fence_') === 0) {
      const mask = kind === 'decor_fence' ? 0 : (parseInt(kind.slice(12), 10) || 0);
      // Soft ground shadow
      if (mask === 0) {
        p(2, 12, 12, 2, 'rgba(0,0,0,0.28)');
        // Isolated short horizontal E-W fence section with end caps
        p(2, 6, 12, 2, '#1e120a'); p(2, 6, 12, 1, '#92400e');
        p(2, 10, 12, 2, '#1e120a'); p(2, 10, 12, 1, '#78350f');
        p(2, 5, 2, 8, '#1e120a'); p(3, 5, 1, 7, '#a16207');
        p(12, 5, 2, 8, '#1e120a'); p(12, 5, 1, 7, '#a16207');
      } else {
        // Vertical N rail (center y=8 -> north edge y=0)
        if (mask & 1) {
          p(6, 0, 4, 8, 'rgba(0,0,0,0.18)');
          p(6, 0, 4, 8, '#1e120a');
          p(7, 0, 2, 8, '#92400e');
          p(7, 0, 1, 8, '#b45309');
        }
        // Vertical S rail (center y=8 -> south edge y=16)
        if (mask & 4) {
          p(6, 8, 4, 8, 'rgba(0,0,0,0.20)');
          p(6, 8, 4, 8, '#1e120a');
          p(7, 8, 2, 8, '#78350f');
          p(7, 8, 1, 8, '#92400e');
        }
        // Horizontal W rails (west edge x=0 -> center x=8)
        if (mask & 8) {
          p(0, 12, 8, 2, 'rgba(0,0,0,0.26)');
          p(0, 6, 8, 2, '#1e120a'); p(0, 6, 8, 1, '#92400e');
          p(0, 10, 8, 2, '#1e120a'); p(0, 10, 8, 1, '#78350f');
        }
        // Horizontal E rails (center x=8 -> east edge x=16)
        if (mask & 2) {
          p(8, 12, 8, 2, 'rgba(0,0,0,0.26)');
          p(8, 6, 8, 2, '#1e120a'); p(8, 6, 8, 1, '#92400e');
          p(8, 10, 8, 2, '#1e120a'); p(8, 10, 8, 1, '#78350f');
        }
      }
      // Central wooden fence post (drawn last so connecting rails tuck cleanly behind)
      p(5, 13, 6, 2, 'rgba(0,0,0,0.32)');
      p(6, 4, 4, 10, '#1e120a');
      p(7, 5, 2, 8, '#92400e');
      p(7, 5, 1, 8, '#b45309');
      p(6, 4, 4, 1, '#d97706');
      return;
    }

    if (kind === 'decor_signpost') {
      sd(8, 13.8, 3.4, 1.3, 0.32);
      p(7, 2, 2, 12, '#1e120a'); p(7, 2, 1, 11, '#78350f');
      p(2, 3, 10, 3, '#1e120a'); p(3, 3, 8, 2, '#b45309'); p(11, 4, 1, 1, '#b45309');
      p(5, 7, 9, 3, '#1e120a'); p(6, 7, 7, 2, '#92400e'); p(13, 8, 1, 1, '#92400e');
      p(7, 1, 2, 1, '#d97706');
      return;
    }

    if (kind === 'decor_barrel_cluster') {
      sd(8, 13.8, 6.6, 1.9, 0.36);
      // Wooden crate (right)
      p(8, 6, 7, 8, '#1e120a'); p(9, 7, 5, 6, '#92400e'); p(9, 7, 5, 1, '#b45309');
      p(9, 9, 5, 1, '#451a03'); p(10, 8, 3, 4, '#78350f');
      // Round iron-hooped barrel (left)
      p(2, 5, 6, 9, '#1e120a'); p(3, 6, 4, 7, '#78350f'); p(3, 5, 4, 2, '#b45309');
      p(2, 7, 6, 1, '#334155'); p(2, 11, 6, 1, '#334155');
      return;
    }

    // --- v2.8.12: 20-Piece Living Town Maturity Ambient Clutter (walkable 16x16 pixel art) ---
    // Residential Yard Pool (1..10)
    if (kind === 'amb_clothesline') {
      p(1, 13, 3, 1, 'rgba(0,0,0,0.25)'); p(12, 13, 3, 1, 'rgba(0,0,0,0.25)');
      p(2, 4, 2, 10, '#1e120a'); p(2, 4, 1, 9, '#78350f');
      p(12, 4, 2, 10, '#1e120a'); p(12, 4, 1, 9, '#78350f');
      p(3, 5, 10, 1, '#d6c7ad');
      // Linen tunic & dyed shirt hanging
      p(4, 6, 3, 4, '#e2e8f0'); p(4, 6, 1, 1, '#cbd5e1');
      p(8, 6, 3, 4, '#60a5fa'); p(9, 6, 1, 3, '#3b82f6');
      p(4, 5, 1, 1, '#92400e'); p(6, 5, 1, 1, '#92400e');
      p(8, 5, 1, 1, '#92400e'); p(10, 5, 1, 1, '#92400e');
      return;
    }
    if (kind === 'amb_rain_barrel') {
      sd(8, 13.8, 4.2, 1.5, 0.32);
      p(4, 5, 8, 9, '#1e120a'); p(5, 6, 6, 7, '#78350f'); p(5, 6, 2, 7, '#92400e');
      p(4, 7, 8, 1, '#334155'); p(4, 11, 8, 1, '#334155');
      p(5, 5, 6, 2, '#0ea5e9'); p(6, 5, 3, 1, '#7dd3fc');
      return;
    }
    if (kind === 'amb_chopping_block') {
      sd(8, 13.8, 5.2, 1.6, 0.32);
      p(4, 8, 7, 6, '#1e120a'); p(5, 9, 5, 4, '#78350f'); p(5, 8, 5, 2, '#d6b88d'); p(6, 9, 3, 1, '#b48a5a');
      // Split log beside stump
      p(10, 11, 4, 3, '#1e120a'); p(11, 12, 2, 1, '#a16207');
      // Wedged hatchet
      p(7, 4, 1, 5, '#b45309'); p(8, 5, 3, 3, '#94a3b8'); p(10, 6, 1, 2, '#e2e8f0');
      return;
    }
    if (kind === 'amb_stepping_stones') {
      p(2, 10, 4, 3, '#475569'); p(3, 10, 2, 1, '#94a3b8');
      p(7, 6, 5, 3, '#64748b'); p(8, 6, 3, 1, '#cbd5e1');
      p(10, 11, 4, 3, '#475569'); p(11, 11, 2, 1, '#94a3b8');
      p(3, 5, 3, 2, '#64748b'); p(6, 9, 1, 1, '#3f6212'); p(10, 10, 1, 1, '#4d7c0f');
      return;
    }
    if (kind === 'amb_clay_pots') {
      sd(8, 13.8, 5.8, 1.6, 0.30);
      p(3, 9, 4, 5, '#1e120a'); p(4, 10, 2, 3, '#c2410c'); p(4, 9, 2, 1, '#ea580c');
      p(8, 7, 5, 7, '#1e120a'); p(9, 8, 3, 5, '#9a3412'); p(9, 7, 3, 1, '#fb923c');
      p(9, 5, 3, 2, '#22c55e'); p(10, 4, 1, 2, '#4ade80');
      p(5, 7, 1, 2, '#16a34a');
      return;
    }
    if (kind === 'amb_wash_tub') {
      sd(8, 13.0, 5.8, 1.6, 0.30);
      p(2, 7, 12, 6, '#1e120a'); p(3, 8, 10, 4, '#78350f');
      p(2, 10, 12, 1, '#334155');
      p(3, 7, 10, 2, '#bae6fd'); p(5, 7, 3, 1, '#f8fafc'); p(9, 8, 2, 1, '#e0f2fe');
      return;
    }
    if (kind === 'amb_kitchen_garden' || kind === 'amb_kitchen_garden_winter') {
      const isWin = kind === 'amb_kitchen_garden_winter';
      p(1, 13, 14, 2, 'rgba(0,0,0,0.28)');
      p(1, 5, 14, 9, '#1e120a'); p(2, 6, 12, 7, '#78350f');
      p(3, 7, 10, 5, isWin ? '#cbd5e1' : '#3b2416');
      if (isWin) {
        p(4, 8, 2, 1, '#e2e8f0'); p(9, 9, 3, 1, '#f1f5f9'); p(6, 7, 2, 1, '#64748b');
      } else {
        p(4, 8, 2, 2, '#15803d'); p(5, 8, 1, 1, '#4ade80');
        p(7, 8, 2, 2, '#16a34a'); p(8, 8, 1, 1, '#86efac');
        p(10, 8, 2, 2, '#15803d'); p(11, 9, 1, 1, '#f97316');
      }
      return;
    }
    if (kind === 'amb_porch_stool') {
      sd(8, 13.0, 4.8, 1.4, 0.28);
      p(4, 9, 2, 4, '#451a03'); p(10, 9, 2, 4, '#451a03');
      p(3, 7, 10, 3, '#1e120a'); p(4, 7, 8, 2, '#b45309'); p(4, 7, 8, 1, '#d97706');
      return;
    }
    if (kind === 'amb_birdhouse_post') {
      p(6, 13, 4, 2, 'rgba(0,0,0,0.28)');
      p(7, 6, 2, 8, '#1e120a'); p(7, 6, 1, 7, '#78350f');
      p(5, 3, 6, 4, '#1e120a'); p(6, 4, 4, 2, '#d6b88d');
      p(4, 2, 8, 2, '#7f1d1d'); p(6, 1, 4, 1, '#991b1b');
      p(7, 4, 2, 1, '#0f172a');
      return;
    }
    if (kind === 'amb_firewood_rack') {
      sd(8, 13.8, 6.0, 1.7, 0.32);
      p(2, 6, 2, 8, '#1e120a'); p(12, 6, 2, 8, '#1e120a');
      p(3, 7, 10, 1, '#78350f');
      // Stacked cut logs
      p(4, 10, 8, 3, '#5c280b'); p(4, 11, 2, 1, '#d6b88d'); p(7, 11, 2, 1, '#b48a5a'); p(10, 11, 2, 1, '#d6b88d');
      p(4, 8, 8, 2, '#78350f'); p(5, 8, 2, 1, '#d6b88d'); p(9, 8, 2, 1, '#b48a5a');
      p(2, 5, 12, 2, '#451a03'); p(3, 5, 10, 1, '#92400e');
      return;
    }
    // Work-Yard & Waterfront Pool (11..15)
    if (kind === 'amb_coiled_nets') {
      p(2, 12, 12, 2, 'rgba(0,0,0,0.3)');
      p(2, 8, 8, 5, '#1e120a'); p(3, 9, 6, 3, '#a89268'); p(4, 9, 2, 1, '#d6c7ad'); p(6, 11, 2, 1, '#78633e');
      p(10, 9, 4, 4, '#1e120a'); p(11, 10, 2, 2, '#78350f'); p(11, 9, 2, 1, '#38bdf8');
      return;
    }
    if (kind === 'amb_moored_rowboat') {
      p(1, 12, 14, 2, 'rgba(0,0,0,0.34)');
      p(1, 7, 14, 5, '#1e120a'); p(2, 8, 12, 3, '#78350f');
      p(3, 8, 10, 1, '#b45309'); p(4, 9, 1, 2, '#451a03'); p(10, 9, 1, 2, '#451a03');
      p(0, 9, 2, 1, '#d6c7ad');
      return;
    }
    if (kind === 'amb_coal_sacks') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.34)');
      p(2, 7, 6, 7, '#1e120a'); p(3, 8, 4, 5, '#6b5344'); p(4, 7, 2, 2, '#1e293b');
      p(7, 8, 6, 6, '#1e120a'); p(8, 9, 4, 4, '#524034'); p(9, 8, 2, 1, '#0f172a');
      p(11, 5, 2, 5, '#475569'); p(12, 5, 1, 1, '#94a3b8');
      return;
    }
    if (kind === 'amb_quench_trough') {
      p(2, 12, 12, 2, 'rgba(0,0,0,0.32)');
      p(2, 6, 12, 7, '#1e293b'); p(3, 7, 10, 5, '#475569'); p(3, 7, 10, 1, '#94a3b8');
      p(4, 8, 8, 2, '#0284c7'); p(5, 8, 3, 1, '#7dd3fc');
      return;
    }
    if (kind === 'amb_hay_bale') {
      p(2, 13, 12, 2, 'rgba(0,0,0,0.3)');
      p(2, 6, 11, 7, '#1e120a'); p(3, 7, 9, 5, '#ca8a04'); p(3, 7, 9, 2, '#facc15');
      p(5, 7, 1, 5, '#713f12'); p(9, 7, 1, 5, '#713f12');
      p(12, 10, 2, 1, '#eab308');
      return;
    }
    // Civic & Roadside Pool (16..20)
    if (kind === 'amb_ale_kegs') {
      sd(8, 13.8, 6.8, 1.8, 0.34);
      p(2, 11, 12, 2, '#451a03');
      p(2, 6, 5, 6, '#1e120a'); p(3, 7, 3, 4, '#78350f'); p(2, 8, 5, 1, '#334155');
      p(9, 6, 5, 6, '#1e120a'); p(10, 7, 3, 4, '#92400e'); p(9, 8, 5, 1, '#334155');
      p(5, 3, 6, 5, '#1e120a'); p(6, 4, 4, 3, '#b45309'); p(5, 5, 6, 1, '#334155');
      return;
    }
    if (kind === 'amb_hitching_post') {
      p(2, 13, 12, 1, 'rgba(0,0,0,0.28)');
      p(3, 6, 2, 8, '#1e120a'); p(3, 6, 1, 7, '#78350f');
      p(11, 6, 2, 8, '#1e120a'); p(11, 6, 1, 7, '#78350f');
      p(2, 6, 12, 2, '#1e120a'); p(3, 6, 10, 1, '#b45309');
      p(6, 8, 1, 3, '#d6c7ad'); p(7, 10, 2, 1, '#d6c7ad');
      return;
    }
    if (kind === 'amb_notice_post') {
      sd(8, 13.8, 5.0, 1.6, 0.32);
      p(4, 9, 2, 5, '#451a03'); p(10, 9, 2, 5, '#451a03');
      p(3, 3, 10, 7, '#1e120a'); p(4, 4, 8, 5, '#78350f');
      p(2, 2, 12, 2, '#451a03'); p(3, 2, 10, 1, '#92400e');
      // Pinned parchment notices
      p(5, 5, 2, 3, '#fef3c7'); p(8, 5, 3, 2, '#e2e8f0'); p(8, 8, 2, 1, '#fde68a');
      return;
    }
    if (kind === 'amb_milestone') {
      sd(8, 13.8, 4.2, 1.5, 0.32);
      p(5, 6, 6, 8, '#1e293b'); p(6, 5, 4, 1, '#1e293b');
      p(6, 6, 4, 7, '#94a3b8'); p(6, 6, 2, 6, '#cbd5e1');
      p(7, 8, 2, 1, '#475569'); p(7, 10, 2, 1, '#475569');
      p(5, 12, 2, 1, '#3f6212');
      return;
    }
    if (kind === 'amb_wildflower_clump' || kind === 'amb_wildflower_clump_autumn' || kind === 'amb_wildflower_clump_winter') {
      if (kind === 'amb_wildflower_clump_winter') {
        p(4, 10, 3, 2, '#64748b'); p(9, 11, 3, 2, '#64748b');
        p(5, 9, 2, 1, '#e2e8f0'); p(9, 10, 2, 1, '#f1f5f9');
        p(7, 8, 1, 3, '#475569');
        return;
      }
      const isAut = kind === 'amb_wildflower_clump_autumn';
      p(3, 9, 10, 4, isAut ? '#4d7c0f' : '#15803d');
      p(4, 8, 2, 2, isAut ? '#d97706' : '#f472b6');
      p(8, 7, 2, 2, isAut ? '#ea580c' : '#fde047');
      p(11, 9, 2, 2, isAut ? '#b45309' : '#e0f2fe');
      p(6, 10, 2, 2, isAut ? '#eab308' : '#a78bfa');
      return;
    }

    // --- Visual Overhaul Pass 2: Baked Station Sprites, Soft Shadows & 1px Contour Frames ---
    const frame = (x, y, w, h, col) => {
      p(x, y, w, 1, col);
      p(x, y + h - 1, w, 1, col);
      p(x, y + 1, 1, Math.max(0, h - 2), col);
      p(x + w - 1, y + 1, 1, Math.max(0, h - 2), col);
    };
    const OUTLINE_COL = 'rgba(10, 14, 20, 0.72)';

    if (kind === 'st_shadow_prop_md') { sd(8, 14.0, 6.2, 2.0, 0.34); return; }
    if (kind === 'st_shadow_prop_sm') { sd(8, 13.8, 4.2, 1.6, 0.32); return; }
    if (kind === 'st_outline_crate')   { frame(2, 2, 12, 11, OUTLINE_COL); return; }
    if (kind === 'st_outline_hearth')  { frame(1, 2, 14, 12, OUTLINE_COL); return; }
    if (kind === 'st_outline_granary') { frame(1, 2, 14, 12, OUTLINE_COL); return; }

    if (kind === 'st_seed_ledger') {
      sd(8, 13.8, 6.0, 1.8, 0.30);
      p(2, 3, 12, 11, '#6b4226'); p(3, 4, 10, 9, '#8b5a2b');
      p(4, 5, 6, 5, '#fef3c7'); p(5, 6, 4, 1, '#475569'); p(5, 8, 3, 1, '#475569');
      p(11, 5, 2, 3, '#10b981'); p(11, 4, 2, 1, '#fde68a');
      frame(2, 3, 12, 11, OUTLINE_COL);
      return;
    }
    if (kind === 'st_case_ledger') {
      sd(8, 13.8, 6.0, 1.8, 0.30);
      p(2, 3, 12, 11, '#3b2642'); p(3, 4, 10, 9, '#583963');
      p(4, 5, 6, 5, '#f8fafc'); p(8, 5, 2, 2, '#ef4444');
      p(5, 7, 4, 1, '#475569'); p(5, 9, 3, 1, '#475569');
      p(11, 5, 3, 3, '#fbbf24'); p(12, 6, 1, 1, '#bae6fd');
      frame(2, 3, 12, 11, OUTLINE_COL);
      return;
    }
    if (kind === 'st_forge_ledger') {
      sd(8, 13.8, 6.0, 1.8, 0.30);
      p(2, 3, 12, 11, '#4a2511'); p(3, 4, 10, 9, '#7c2d12');
      p(4, 5, 6, 5, '#e2e8f0'); p(5, 6, 4, 3, '#0f172a');
      p(11, 6, 3, 2, '#94a3b8'); p(11, 9, 2, 1, '#f59e0b');
      frame(2, 3, 12, 11, OUTLINE_COL);
      return;
    }
    if (kind === 'st_alchemy_ledger') {
      sd(8, 13.8, 6.0, 1.8, 0.30);
      p(2, 3, 12, 11, '#134e4a'); p(3, 4, 10, 7, '#0f766e');
      p(4, 5, 5, 4, '#fef3c7'); p(10, 6, 3, 3, '#94a3b8'); p(11, 5, 2, 2, '#2dd4bf');
      frame(2, 3, 12, 11, OUTLINE_COL);
      return;
    }
    if (kind === 'st_morgue_slab') {
      sd(8, 13.6, 6.2, 1.8, 0.34);
      p(2, 9, 3, 4, '#5c4028'); p(11, 9, 3, 4, '#5c4028');
      p(1, 4, 14, 7, '#64748b'); p(2, 5, 12, 5, '#94a3b8');
      p(3, 7, 8, 1, '#475569'); p(12, 5, 2, 3, '#cbd5e1');
      frame(1, 4, 14, 7, OUTLINE_COL);
      return;
    }
    if (kind === 'st_iron_ore') {
      sd(8, 13.8, 6.2, 2.0, 0.36);
      p(2, 5, 12, 8, '#334155'); p(3, 4, 10, 5, '#475569');
      p(4, 6, 3, 2, '#b45309'); p(9, 8, 3, 2, '#b45309');
      p(5, 6, 1, 1, '#ea580c'); p(10, 8, 1, 1, '#ea580c');
      return;
    }
    if (kind === 'st_ironwood_tree') {
      sd(8, 14.0, 5.6, 2.0, 0.34);
      p(6, 8, 4, 6, '#3b2416'); p(2, 2, 12, 7, '#1f2937');
      p(3, 3, 10, 5, '#2d3b2e'); p(7, 9, 2, 4, '#785a46');
      return;
    }
    if (kind === 'st_granite_node') {
      sd(8, 13.8, 6.2, 2.0, 0.36);
      p(2, 5, 12, 8, '#64748b'); p(3, 4, 10, 5, '#94a3b8');
      p(4, 5, 2, 1, '#e2e8f0'); p(9, 6, 2, 1, '#e2e8f0'); p(6, 9, 2, 1, '#e2e8f0');
      return;
    }
    if (kind === 'st_bloomery_cold' || kind === 'st_bloomery_hot') {
      sd(8, 14.4, 6.4, 2.0, 0.40);
      p(2, 2, 12, 12, '#334155'); p(3, 1, 10, 4, '#64748b'); p(5, 2, 6, 2, '#0f172a');
      if (kind === 'st_bloomery_hot') {
        p(5, 9, 6, 4, '#f97316'); p(6, 10, 4, 2, '#fde047');
      } else {
        p(5, 9, 6, 4, '#1e293b');
      }
      frame(2, 2, 12, 12, OUTLINE_COL);
      return;
    }
    if (kind === 'st_anvil') {
      sd(8, 13.8, 5.2, 1.8, 0.34);
      p(4, 8, 8, 5, '#6b4226'); p(2, 5, 11, 3, '#1e293b');
      p(1, 6, 3, 2, '#1e293b'); p(4, 5, 8, 1, '#94a3b8');
      frame(2, 5, 11, 3, OUTLINE_COL);
      return;
    }
    if (kind === 'st_alembic') {
      sd(8, 14.2, 5.8, 1.8, 0.32);
      p(3, 10, 10, 4, '#475569'); p(4, 5, 6, 5, '#b45309');
      p(5, 3, 4, 2, '#d97706'); p(9, 4, 3, 2, '#5eead4'); p(11, 5, 2, 5, '#5eead4');
      frame(3, 5, 10, 9, OUTLINE_COL);
      return;
    }
    if (kind === 'st_brewing_vat') {
      sd(8, 14.2, 6.2, 2.0, 0.36);
      p(2, 3, 11, 10, '#4a250c'); p(3, 4, 9, 8, '#78350f');
      p(2, 5, 11, 2, '#d97706'); p(2, 10, 11, 2, '#d97706');
      p(4, 3, 7, 2, '#fde68a');
      p(12, 6, 3, 6, '#5c2d0e'); p(12, 8, 3, 1, '#fbbf24');
      frame(2, 3, 11, 10, OUTLINE_COL);
      return;
    }
    if (kind === 'town_well') {
      sd(8, 14.2, 6.2, 2.0, 0.38);
      p(3, 7, 10, 7, '#64748b'); p(4, 7, 8, 6, '#94a3b8');
      p(4, 8, 8, 3, '#0ea5e9'); p(5, 8, 6, 2, '#38bdf8');
      p(2, 2, 2, 10, '#5c2d0e'); p(12, 2, 2, 10, '#5c2d0e');
      p(1, 1, 14, 3, '#78350f'); p(2, 1, 12, 1, '#b45309');
      p(4, 5, 8, 1, '#451a03'); p(7, 5, 2, 4, '#d6d3d1');
      frame(3, 7, 10, 7, OUTLINE_COL);
      return;
    }
    if (kind === 'market_stall') {
      sd(8, 14.4, 6.6, 1.9, 0.36);
      p(2, 4, 1, 10, '#5c2d0e'); p(13, 4, 1, 10, '#5c2d0e');
      p(2, 8, 12, 5, '#78350f'); p(3, 9, 10, 1, '#b45309');
      p(3, 7, 3, 2, '#ef4444'); p(7, 7, 2, 2, '#eab308'); p(10, 7, 3, 2, '#22c55e');
      p(1, 2, 14, 4, '#dc2626');
      p(3, 2, 2, 4, '#fef3c7'); p(7, 2, 2, 4, '#fef3c7'); p(11, 2, 2, 4, '#fef3c7');
      frame(1, 2, 14, 4, OUTLINE_COL);
      return;
    }
    if (kind === 'notice_board') {
      sd(8, 14.2, 5.4, 1.6, 0.34);
      p(3, 5, 2, 9, '#5c2d0e'); p(11, 5, 2, 9, '#5c2d0e');
      p(2, 2, 12, 8, '#78350f'); p(3, 3, 10, 6, '#92400e');
      p(4, 4, 3, 3, '#fef3c7'); p(8, 4, 4, 2, '#fde68a'); p(8, 7, 3, 1, '#fca5a5');
      p(5, 4, 1, 1, '#b91c1c'); p(9, 4, 1, 1, '#b91c1c');
      frame(2, 2, 12, 8, OUTLINE_COL);
      return;
    }
    if (kind === 'hnefatafl_table') {
      sd(8, 13.8, 5.6, 1.8, 0.34);
      p(3, 4, 10, 9, '#5c2d0e'); p(4, 5, 8, 7, '#d6b485');
      p(5, 6, 2, 2, '#92400e'); p(9, 6, 2, 2, '#92400e'); p(7, 8, 2, 2, '#92400e');
      p(7, 8, 1, 1, '#fef08a'); p(5, 6, 1, 1, '#1e293b'); p(10, 10, 1, 1, '#f8fafc');
      frame(3, 4, 10, 9, OUTLINE_COL);
      return;
    }
    if (kind === 'story_firepit') {
      sd(8, 14.0, 6.2, 2.0, 0.36);
      p(3, 6, 10, 7, '#475569'); p(4, 5, 8, 9, '#64748b');
      p(5, 7, 6, 5, '#1e293b');
      p(5, 8, 6, 3, '#ea580c'); p(6, 6, 4, 4, '#f97316'); p(7, 7, 2, 2, '#fde047');
      return;
    }
    if (kind === 'sparring_dummy') {
      sd(8, 14.2, 4.6, 1.6, 0.34);
      p(7, 8, 2, 6, '#5c2d0e'); p(5, 13, 6, 1, '#78350f');
      p(3, 5, 10, 2, '#78350f'); p(5, 4, 6, 6, '#b45309');
      p(6, 2, 4, 3, '#d6b485'); p(6, 6, 4, 1, '#fef08a');
      frame(5, 4, 6, 6, OUTLINE_COL);
      return;
    }
    if (kind === 'quoits_pit') {
      p(2, 4, 12, 9, '#92400e'); p(3, 5, 10, 7, '#d4b483');
      p(7, 7, 2, 3, '#475569'); p(7, 6, 2, 1, '#cbd5e1');
      p(5, 8, 2, 2, '#ef4444'); p(9, 8, 2, 2, '#3b82f6');
      frame(2, 4, 12, 9, '#5c2d0e');
      return;
    }
    if (kind === 'bowling_lane') {
      p(2, 1, 12, 14, '#78350f'); p(3, 2, 10, 12, '#d6a96c');
      p(5, 2, 1, 12, '#b48349'); p(10, 2, 1, 12, '#b48349');
      // White skittle pins at top
      p(5, 3, 1, 2, '#f8fafc'); p(7, 3, 1, 2, '#f8fafc'); p(9, 3, 1, 2, '#f8fafc');
      p(6, 5, 1, 2, '#f8fafc'); p(8, 5, 1, 2, '#f8fafc');
      // Dark maple bowling ball
      p(6, 10, 3, 3, '#1e293b'); p(7, 10, 1, 1, '#94a3b8');
      frame(2, 1, 12, 14, '#451a03');
      return;
    }
    if (kind === 'maypole') {
      sd(8, 14.4, 5.2, 1.8, 0.34);
      p(7, 2, 2, 12, '#d6b485'); p(6, 1, 4, 2, '#fbbf24');
      p(4, 3, 3, 1, '#ec4899'); p(9, 3, 3, 1, '#38bdf8');
      p(3, 5, 4, 1, '#facc15'); p(9, 5, 4, 1, '#4ade80');
      p(2, 7, 5, 1, '#38bdf8'); p(9, 7, 5, 1, '#ec4899');
      p(2, 9, 3, 2, '#facc15'); p(11, 9, 3, 2, '#4ade80');
      return;
    }
    if (kind === 'wood_gate_h' || kind === 'wood_gate_h_open') {
      // Hinge posts flanking E-W opening (connects seamlessly to E/W Timber Fences)
      p(0, 6, 3, 2, '#1e120a'); p(0, 6, 2, 1, '#92400e');
      p(13, 6, 3, 2, '#1e120a'); p(14, 6, 2, 1, '#92400e');
      p(0, 10, 3, 2, '#1e120a'); p(13, 10, 3, 2, '#1e120a');
      p(1, 4, 3, 10, '#1e120a'); p(2, 4, 1, 9, '#a16207');
      p(12, 4, 3, 10, '#1e120a'); p(13, 4, 1, 9, '#a16207');
      if (kind === 'wood_gate_h') {
        p(3, 12, 10, 2, 'rgba(0,0,0,0.26)');
        p(4, 5, 8, 2, '#1e120a'); p(4, 5, 8, 1, '#b45309');
        p(4, 10, 8, 2, '#1e120a'); p(4, 10, 8, 1, '#92400e');
        p(5, 6, 2, 4, '#78350f'); p(9, 6, 2, 4, '#78350f');
        p(6, 8, 4, 1, '#b45309'); // cross-brace hint
        p(3, 6, 1, 2, '#94a3b8'); p(3, 10, 1, 1, '#94a3b8'); // iron hinges
        p(12, 8, 1, 2, '#cbd5e1'); // iron latch
      } else {
        // Swung-open leaf pivoting inward from West hinge post
        p(3, 1, 3, 5, '#1e120a'); p(4, 2, 1, 4, '#b45309');
        p(3, 6, 1, 1, '#94a3b8');
      }
      return;
    }
    if (kind === 'wood_gate_v' || kind === 'wood_gate_v_open') {
      // Hinge posts flanking N-S opening (connects seamlessly to N/S Timber Fences)
      p(6, 0, 4, 3, '#1e120a'); p(7, 0, 2, 2, '#92400e');
      p(6, 13, 4, 3, '#1e120a'); p(7, 14, 2, 2, '#78350f');
      p(5, 1, 6, 3, '#1e120a'); p(6, 2, 4, 1, '#a16207');
      p(5, 12, 6, 3, '#1e120a'); p(6, 13, 4, 1, '#a16207');
      if (kind === 'wood_gate_v') {
        p(6, 4, 4, 8, '#1e120a'); p(7, 4, 2, 8, '#b45309');
        p(6, 5, 1, 1, '#94a3b8'); p(6, 10, 1, 1, '#94a3b8'); // hinges
        p(9, 7, 1, 2, '#cbd5e1'); // latch
      } else {
        // Swung-open leaf pivoting eastward from North hinge post
        p(10, 2, 5, 3, '#1e120a'); p(11, 3, 3, 1, '#b45309');
        p(10, 3, 1, 1, '#94a3b8');
      }
      return;
    }
    if (kind === 'int_corner_lantern') {
      sd(8, 13.8, 3.6, 1.3, 0.32);
      // Small weathered stone plinth
      p(5, 12, 6, 2, '#1e293b'); p(6, 12, 4, 1, '#64748b');
      // Slender iron-and-timber corner post
      p(6, 5, 3, 7, '#0f172a'); p(7, 5, 1, 7, '#475569');
      // Curved overhanging bracket arm
      p(6, 3, 5, 1, '#0f172a'); p(7, 3, 3, 1, '#64748b'); p(10, 4, 1, 1, '#334155');
      // Dark-iron lantern housing with warm amber glass panes
      p(8, 4, 5, 5, '#0f172a');
      p(9, 4, 3, 1, '#334155');
      p(9, 5, 3, 3, '#b45309');
      p(9, 5, 2, 2, '#f59e0b');
      p(10, 6, 1, 1, '#fde047');
      return;
    }
    if (kind === 'int_corner_signpost') {
      sd(8, 13.8, 3.5, 1.3, 0.32);
      // Weathered oak post with dark outline
      p(6, 3, 4, 11, '#1e120a'); p(7, 4, 2, 9, '#6f3e19'); p(7, 4, 1, 9, '#8b5226');
      // Upper directional arrow plank pointing East
      p(5, 4, 9, 3, '#1e120a'); p(6, 5, 7, 1, '#b45309'); p(13, 5, 1, 1, '#92400e');
      p(8, 5, 1, 1, '#cbd5e1');
      // Lower directional arrow plank pointing West
      p(2, 8, 9, 3, '#1e120a'); p(3, 9, 7, 1, '#92400e'); p(2, 9, 1, 1, '#b45309');
      p(7, 9, 1, 1, '#cbd5e1');
      return;
    }
  }

  function ensurePropSprites(S) {
    if (_propSpritesBaked && _propSpriteSize === S) return;
    _propSpriteSize = S;
    _propSpritesBaked = true;
    if (typeof document === 'undefined' || !document.createElement) return;
    const scale = S / 16;
    for (let i = 0; i < PROP_SPRITE_KEYS.length; i++) {
      const key = PROP_SPRITE_KEYS[i];
      try {
        const cv = document.createElement('canvas');
        cv.width = S;
        cv.height = S;
        const c2 = cv.getContext && cv.getContext('2d');
        if (!c2) { _propSpriteCache[key] = null; continue; }
        c2.clearRect(0, 0, S, S);
        if (scale !== 1) {
          c2.save();
          c2.scale(scale, scale);
          paintPixelProp(c2, key, 0, 0);
          c2.restore();
        } else {
          paintPixelProp(c2, key, 0, 0);
        }
        _propSpriteCache[key] = cv;
      } catch (_) {
        _propSpriteCache[key] = null;
      }
    }
  }

  function bakeAmbientClutterLayer(targetCtx, S, season, minX, minY, maxX, maxY) {
    const w = App.world;
    const keys = Sim.AMBIENT_CLUTTER_KEYS;
    if (!targetCtx || !w || !w.ambientClutterGrid || !keys) return;
    ensurePropSprites(S);
    const ag = w.ambientClutterGrid;
    const W = w.w;
    const H = w.h;
    const x0 = (minX !== undefined && minX >= 0) ? (minX | 0) : 0;
    const y0 = (minY !== undefined && minY >= 0) ? (minY | 0) : 0;
    const x1 = (maxX !== undefined && maxX < W) ? (maxX | 0) : (W - 1);
    const y1 = (maxY !== undefined && maxY < H) ? (maxY | 0) : (H - 1);
    const isWin = season === 'Winter';
    const isAut = season === 'Autumn';
    for (let y = y0; y <= y1; y++) {
      const off = y * W;
      const py = y * S;
      for (let x = x0; x <= x1; x++) {
        const cid = ag[off + x];
        if (cid <= 0 || cid >= keys.length) continue;
        let k = keys[cid];
        if (!k) continue;
        if (cid === 7 && isWin) k = 'amb_kitchen_garden_winter';
        else if (cid === 20) {
          if (isWin) k = 'amb_wildflower_clump_winter';
          else if (isAut) k = 'amb_wildflower_clump_autumn';
        }
        blitPropSprite(targetCtx, k, x * S, py, S);
      }
    }
  }

  function blitPropSprite(targetCtx, key, px, py, S) {
    const sp = _propSpriteCache[key];
    if (sp && targetCtx.drawImage) {
      targetCtx.drawImage(sp, px, py);
    } else if (S === 16) {
      paintPixelProp(targetCtx, key, px, py);
    } else {
      targetCtx.save();
      targetCtx.translate(px, py);
      targetCtx.scale(S / 16, S / 16);
      paintPixelProp(targetCtx, key, 0, 0);
      targetCtx.restore();
    }
  }

    return {
      FENCE_SPRITE_KEYS,
      PROP_SPRITE_KEYS,
      getTimberFenceMask,
      paintPixelProp,
      ensurePropSprites,
      bakeAmbientClutterLayer,
      blitPropSprite
    };
  };
})();
