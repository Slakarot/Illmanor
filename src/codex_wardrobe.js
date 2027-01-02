/* ==========================================================================
 * Illmanor — Codex Special Guest Wardrobe Recipes & Pixel Accent Overlays
 * Global `window.Sim.CODEX_WARDROBE` & `window.Sim.drawCodexAccent` (file://-safe)
 * ========================================================================== */
(function () {
  'use strict';
  const Sim = (window.Sim = window.Sim || {});

  const CODEX_WARDROBE = {
  // 1. Ted Bundy
  theodore_mundy: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#4a3222',
    outfit: 'peasant_pants',
    outfitTint: '#6b4c35',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 2. Bruce Wayne
  deuce_lane: {
    skin: 1,
    skinTint: null,
    hair: 'slick',
    hairTint: '#14161c',
    outfit: 'alchemist_coat',
    outfitTint: '#1e222b',
    cloak: 'cloak_hood',
    cloakTint: '#14161c',
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'bat_emblem'
  },

  // 3. Michael Jackson
  michelle_yaxson: {
    skin: 2,
    skinTint: null,
    hair: 'curly',
    hairTint: '#121214',
    outfit: 'alchemist_coat',
    outfitTint: '#b81d24',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'rain_hat',
    hatTint: '#18181c',
    accent: 'white_glove'
  },

  // 4. Gordon Ramsay
  gordie_hamsey: {
    skin: 1,
    skinTint: null,
    hair: 'spiky',
    hairTint: '#d8be6a',
    outfit: 'blacksmith_apron',
    outfitTint: '#eceef0',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 5. Dexter Morgan
  morgan_deckstur: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#6e3f28',
    outfit: 'blacksmith_apron',
    outfitTint: '#3f4a36',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'blood_spatter'
  },

  // 6. Kratos
  tosark: {
    skinTint: '#e2e4e8',
    hair: 'none',
    hairTint: null,
    outfit: 'forester_tunic',
    outfitTint: '#5c3b28',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'kratos_mark'
  },

  // 7. Sherlock Holmes
  shirley_combs: {
    skin: 1,
    skinTint: null,
    hair: 'curly',
    hairTint: '#241c18',
    outfit: 'alchemist_coat',
    outfitTint: '#4b453c',
    cloak: 'cloak_hood',
    cloakTint: '#5c5346',
    face: 'none',
    hat: 'rain_hat',
    hatTint: '#6e614e',
    accent: 'pipe'
  },

  // 8. Jeffrey Dahmer
  geoff_mahdur: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#c9ae68',
    outfit: 'peasant_pants',
    outfitTint: '#9e9278',
    cloak: 'none',
    cloakTint: null,
    face: 'goggles',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 9. Clark Kent
  lark_dent: {
    skin: 1,
    skinTint: null,
    hair: 'slick',
    hairTint: '#161820',
    outfit: 'alchemist_coat',
    outfitTint: '#2b4c8c',
    cloak: 'none',
    cloakTint: null,
    face: 'goggles',
    hat: 'none',
    hatTint: null,
    accent: 'red_tie'
  },

  // 10. Deckard Cain
  kane_deckerd: {
    skin: 1,
    skinTint: null,
    hair: 'long',
    hairTint: '#d0d2d6',
    outfit: 'alchemist_coat',
    outfitTint: '#5a4636',
    cloak: 'cloak_hood',
    cloakTint: '#6e5742',
    face: 'none',
    hat: 'hood',
    hatTint: '#6e5742',
    accent: 'white_beard'
  },

  // 11. Ash Ketchum
  cash_etchem: {
    skin: 1,
    skinTint: null,
    hair: 'spiky',
    hairTint: '#18181c',
    outfit: 'forester_tunic',
    outfitTint: '#2c5fb8',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'bandana',
    hatTint: '#cc2929',
    accent: 'cheek_bolts'
  },

  // 12. Bear Grylls
  cub_stoves: {
    skin: 2,
    skinTint: null,
    hair: 'short',
    hairTint: '#4f3a28',
    outfit: 'forester_tunic',
    outfitTint: '#6b6e44',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 13. Jim Jones
  james_jonah: {
    skin: 1,
    skinTint: null,
    hair: 'slick',
    hairTint: '#1a1818',
    outfit: 'alchemist_coat',
    outfitTint: '#362626',
    cloak: 'none',
    cloakTint: null,
    face: 'goggles',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 14. Peter Parker
  pete_driver: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#543824',
    outfit: 'forester_tunic',
    outfitTint: '#c42b2b',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'spider_emblem'
  },

  // 15. Tom Riddle
  thomas_quizzle: {
    skinTint: '#dfe3e6',
    hair: 'slick',
    hairTint: '#18161a',
    outfit: 'alchemist_coat',
    outfitTint: '#1c2620',
    cloak: 'cloak_hood',
    cloakTint: '#143322',
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'green_scarf'
  },

  // 16. Nico Bellic
  nicole_bellis: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#2b2420',
    outfit: 'angler_pants',
    outfitTint: '#4c5742',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 17. Gustave (Expedition 33)
  monsieur_g: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#4a3525',
    outfit: 'alchemist_coat',
    outfitTint: '#1f2636',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'metal_arm'
  },

  // 18. Cloud Strife
  stroud_clyfe: {
    skin: 1,
    skinTint: null,
    hair: 'spiky',
    hairTint: '#e8d04a',
    outfit: 'forester_tunic',
    outfitTint: '#2b2c4a',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'pauldron'
  },

  // 19. Lara Croft
  laura_loft: {
    skin: 2,
    skinTint: null,
    hair: 'ponytail',
    hairTint: '#4a2e1e',
    outfit: 'forester_tunic',
    outfitTint: '#3b8c8c',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 20. Solid Snake
  jake_firm: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#3d2c20',
    outfit: 'forester_tunic',
    outfitTint: '#48505c',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'bandana',
    hatTint: '#3a424d',
    accent: 'headband'
  },

  // 21. Walter White
  wilt_blanco: {
    skin: 1,
    skinTint: null,
    hair: 'none',
    hairTint: null,
    outfit: 'alchemist_coat',
    outfitTint: '#d4b830',
    cloak: 'none',
    cloakTint: null,
    face: 'goggles',
    hat: 'rain_hat',
    hatTint: '#1e1e22',
    accent: 'goatee'
  },

  // 22. Elvis Presley
  sivle_peselry: {
    skin: 1,
    skinTint: null,
    hair: 'slick',
    hairTint: '#141418',
    outfit: 'alchemist_coat',
    outfitTint: '#f0eee8',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'gold_collar'
  },

  // 23. Geralt
  gerald_rivera: {
    skin: 0,
    skinTint: null,
    hair: 'ponytail',
    hairTint: '#e6e8ec',
    outfit: 'forester_tunic',
    outfitTint: '#2b2d33',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'witcher_scar'
  },

  // 24. Solaire of Astora
  sal_aire: {
    skin: 1,
    skinTint: null,
    hair: 'none',
    hairTint: null,
    outfit: 'forester_tunic',
    outfitTint: '#e8e4d8',
    cloak: 'cloak_hood',
    cloakTint: '#2d6b3c',
    face: 'none',
    hat: 'hood',
    hatTint: '#9ea4ad',
    accent: 'sun_emblem'
  },

  // 25. Charles Manson
  chuck_mason: {
    skin: 1,
    skinTint: null,
    hair: 'long',
    hairTint: '#3b291e',
    outfit: 'peasant_pants',
    outfitTint: '#594b3e',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'brown_beard'
  },

  // 26. Tony Stark
  stony_tark: {
    skin: 1,
    skinTint: null,
    hair: 'slick',
    hairTint: '#1e1a18',
    outfit: 'alchemist_coat',
    outfitTint: '#9e1b1b',
    cloak: 'none',
    cloakTint: null,
    face: 'goggles',
    hat: 'none',
    hatTint: null,
    accent: 'arc_reactor'
  },

  // 27. Chuck Norris
  charles_ironsr: {
    skin: 2,
    skinTint: null,
    hair: 'short',
    hairTint: '#7a4526',
    outfit: 'angler_pants',
    outfitTint: '#3e5c7a',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'ginger_beard'
  },

  // 28. Steve Irwin
  steph_winir: {
    skin: 2,
    skinTint: null,
    hair: 'short',
    hairTint: '#c9a65b',
    outfit: 'forester_tunic',
    outfitTint: '#c4b078',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 29. Bob Ross
  robert_rass: {
    skin: 1,
    skinTint: null,
    hair: 'curly',
    hairTint: '#593b26',
    outfit: 'peasant_pants',
    outfitTint: '#6b93b8',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'brown_beard'
  },

  // 30. Andre of Astora
  andrew_bonfire: {
    skin: 2,
    skinTint: null,
    hair: 'long',
    hairTint: '#c4c6cc',
    outfit: 'blacksmith_apron',
    outfitTint: '#5c4636',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'white_beard'
  },

  // 31. Chosen Undead
  john_darksoul: {
    skin: 1,
    skinTint: null,
    hair: 'none',
    hairTint: null,
    outfit: 'forester_tunic',
    outfitTint: '#2f4b73',
    cloak: 'cloak_hood',
    cloakTint: '#2f4b73',
    face: 'none',
    hat: 'hood',
    hatTint: '#8a929e',
    accent: 'knight_visor'
  },

  // 32. Pamela Isley
  ivy_nox: {
    skinTint: '#6fa85c',
    hair: 'long',
    hairTint: '#c92a2a',
    outfit: 'peasant_dress',
    outfitTint: '#2b6e34',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 33. Bob the Builder
  bill_bobber: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#4a3220',
    outfit: 'angler_pants',
    outfitTint: '#2f5d9e',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'rain_hat',
    hatTint: '#e8c426',
    accent: null
  },

  // 34. Paul Bunyan
  raul_bunion: {
    skin: 2,
    skinTint: null,
    hair: 'short',
    hairTint: '#241a14',
    outfit: 'forester_tunic',
    outfitTint: '#b82929',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'bandana',
    hatTint: '#8c1d1d',
    accent: 'brown_beard'
  },

  // 35. Agent 47
  gent_a_forth_vii: {
    skin: 1,
    skinTint: null,
    hair: 'none',
    hairTint: null,
    outfit: 'alchemist_coat',
    outfitTint: '#181a1f',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'red_tie'
  },

  // 36. Johnny Silverhand
  johnathan_goldfoot: {
    skin: 1,
    skinTint: null,
    hair: 'long',
    hairTint: '#18181c',
    outfit: 'forester_tunic',
    outfitTint: '#26282e',
    cloak: 'none',
    cloakTint: null,
    face: 'goggles',
    hat: 'none',
    hatTint: null,
    accent: 'metal_arm'
  },

  // 37. Gregory House
  greg_shelter: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#594e45',
    outfit: 'alchemist_coat',
    outfitTint: '#3d424a',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 38. George Washington
  jorge_bathless: {
    skin: 1,
    skinTint: null,
    hair: 'ponytail',
    hairTint: '#e8eaed',
    outfit: 'alchemist_coat',
    outfitTint: '#223a63',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'gold_epaulettes'
  },

  // 39. Bernie Sanders
  bennie_sandy: {
    skin: 1,
    skinTint: null,
    hair: 'curly',
    hairTint: '#e4e6eb',
    outfit: 'alchemist_coat',
    outfitTint: '#6b6554',
    cloak: 'none',
    cloakTint: null,
    face: 'goggles',
    hat: 'none',
    hatTint: null,
    accent: 'mittens'
  },

  // 40. Gwyn, Lord of Cinder
  gwyneth_sindere: {
    skinTint: '#d6d4d0',
    hair: 'long',
    hairTint: '#e6e8ec',
    outfit: 'alchemist_coat',
    outfitTint: '#8a7d6d',
    cloak: 'cloak_hood',
    cloakTint: '#5c2c24',
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'crown'
  },

  // 41. Princess Azula
  lady_azul: {
    skin: 1,
    skinTint: null,
    hair: 'ponytail',
    hairTint: '#141418',
    outfit: 'forester_tunic',
    outfitTint: '#8c1c1c',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'gold_hairpin'
  },

  // 42. Sly Cooper
  cooper_sky: {
    skinTint: '#7a808a',
    hair: 'none',
    hairTint: null,
    outfit: 'forester_tunic',
    outfitTint: '#2c5fb8',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'rain_hat',
    hatTint: '#2c5fb8',
    accent: 'domino_mask'
  },

  // 43. Robin Hood
  rob_wood: {
    skin: 1,
    skinTint: null,
    hair: 'short',
    hairTint: '#5e3c23',
    outfit: 'forester_tunic',
    outfitTint: '#2e6e36',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'pointed_hat',
    hatTint: '#24572b',
    accent: null
  },

  // 44. Clayton (Tarzan)
  clay_tonne: {
    skin: 2,
    skinTint: null,
    hair: 'slick',
    hairTint: '#3b281c',
    outfit: 'forester_tunic',
    outfitTint: '#b8a472',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'mustache'
  },

  // 45. Elmer Fudd
  elver_spud: {
    skin: 1,
    skinTint: null,
    hair: 'none',
    hairTint: null,
    outfit: 'forester_tunic',
    outfitTint: '#8f3428',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'rain_hat',
    hatTint: '#a63429',
    accent: null
  },

  // 46. Mike Tyson
  mick_taisin: {
    skin: 4,
    skinTint: null,
    hair: 'short',
    hairTint: '#141416',
    outfit: 'peasant_pants',
    outfitTint: '#1e1e24',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'face_tattoo'
  },

  // 47. Tifa Lockhart
  tina_trapheart: {
    skin: 1,
    skinTint: null,
    hair: 'long',
    hairTint: '#18161a',
    outfit: 'peasant_dress',
    outfitTint: '#e6e6eb',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: 'red_gloves'
  },

  // 48. Severus Snape
  veruses_panes: {
    skin: 0,
    skinTint: null,
    hair: 'bob',
    hairTint: '#121216',
    outfit: 'alchemist_coat',
    outfitTint: '#16161c',
    cloak: 'cloak_hood',
    cloakTint: '#121216',
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  },

  // 49. Paracelsus
  perry_celsius: {
    skin: 1,
    skinTint: null,
    hair: 'long',
    hairTint: '#4d3c2e',
    outfit: 'alchemist_coat',
    outfitTint: '#3e4a38',
    cloak: 'none',
    cloakTint: null,
    face: 'goggles',
    hat: 'hood',
    hatTint: '#2b3328',
    accent: null
  },

  // 50. Perry Cox
  larry_pox: {
    skin: 1,
    skinTint: null,
    hair: 'curly',
    hairTint: '#593d28',
    outfit: 'peasant_pants',
    outfitTint: '#2e7d7b',
    cloak: 'none',
    cloakTint: null,
    face: 'none',
    hat: 'none',
    hatTint: null,
    accent: null
  }
};

/**
 * Draws a 2–6px iconic accent overlay on top of a composited Mana Seed sprite.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} accentKey
 * @param {number} cx - Character horizontal center (px)
 * @param {number} cy - Character upper-torso/neck anchor (px)
 * @param {string|number} dir - 'down'|'up'|'left'|'right' (or 0=down, 1=up, 2=right, 3=left)
 * @param {number} [bobY=0] - Walk-cycle vertical bob offset (px)
 */
function drawCodexAccent(ctx, accentKey, cx, cy, dir, bobY = 0) {
  if (!accentKey) return;

  const isUp = dir === 'up' || dir === 1;
  const isLeft = dir === 'left' || dir === 3;
  const isRight = dir === 'right' || dir === 2;
  const x = Math.round(cx);
  const y = Math.round(cy + bobY);

  // Side-profile horizontal shift for face/chest features
  const fx = isLeft ? -2 : isRight ? 2 : 0;

  switch (accentKey) {
    // --- FACIAL HAIR ---
    case 'white_beard':
      if (isUp) return;
      ctx.fillStyle = '#e6e8ec';
      ctx.fillRect(x - 2 + fx, y - 3, 5, 3);
      ctx.fillRect(x - 1 + fx, y, 3, 2);
      break;

    case 'brown_beard':
      if (isUp) return;
      ctx.fillStyle = '#4a3020';
      ctx.fillRect(x - 2 + fx, y - 3, 5, 3);
      ctx.fillRect(x - 1 + fx, y, 3, 1);
      break;

    case 'ginger_beard':
      if (isUp) return;
      ctx.fillStyle = '#8c4a24';
      ctx.fillRect(x - 2 + fx, y - 3, 5, 3);
      ctx.fillRect(x - 1 + fx, y, 3, 1);
      break;

    case 'goatee':
      if (isUp) return;
      ctx.fillStyle = '#4a3525';
      ctx.fillRect(x - 1 + fx, y - 2, 3, 2);
      break;

    case 'mustache':
      if (isUp) return;
      ctx.fillStyle = '#3b281c';
      ctx.fillRect(x - 2 + fx, y - 3, 5, 1);
      break;

    // --- FACE / HEAD ---
    case 'kratos_mark':
      if (!isUp) {
        ctx.fillStyle = '#b81d24';
        ctx.fillRect(x - 2 + fx, y - 7, 1, 3); // crimson eye stripe
        ctx.fillStyle = '#2b2420';
        ctx.fillRect(x - 2 + fx, y - 3, 5, 2); // dark beard
      }
      ctx.fillStyle = '#b81d24';
      ctx.fillRect(x - 3, y, 2, 2); // shoulder tattoo slash
      break;

    case 'witcher_scar':
      if (isUp) return;
      ctx.fillStyle = '#c47b7b';
      ctx.fillRect(x - 2 + fx, y - 6, 1, 3);
      break;

    case 'face_tattoo':
      if (isUp) return;
      ctx.fillStyle = '#18181c';
      ctx.fillRect(x - 2 + fx, y - 6, 2, 2);
      break;

    case 'cheek_bolts':
      if (isUp) return;
      ctx.fillStyle = '#2b2420';
      ctx.fillRect(x - 3 + fx, y - 4, 1, 1);
      ctx.fillRect(x + 2 + fx, y - 4, 1, 1);
      break;

    case 'domino_mask':
      if (isUp) return;
      ctx.fillStyle = '#14161c';
      ctx.fillRect(x - 3 + fx, y - 5, 6, 2);
      break;

    case 'knight_visor':
      if (isUp) return;
      ctx.fillStyle = '#1c2026';
      ctx.fillRect(x - 2 + fx, y - 5, 5, 1);
      ctx.fillStyle = '#b8c0cc';
      ctx.fillRect(x - 2 + fx, y - 6, 5, 1);
      break;

    case 'headband':
      ctx.fillStyle = '#2c3540';
      ctx.fillRect(x - 3, y - 7, 7, 1);
      if (isUp || isLeft || isRight) {
        ctx.fillRect(x + (isRight ? -4 : 3), y - 6, 2, 2); // trailing knot
      }
      break;

    case 'crown':
      ctx.fillStyle = '#e8c426';
      ctx.fillRect(x - 3, y - 9, 7, 1);
      ctx.fillRect(x - 3, y - 10, 1, 1);
      ctx.fillRect(x, y - 10, 1, 1);
      ctx.fillRect(x + 3, y - 10, 1, 1);
      break;

    case 'gold_hairpin':
      ctx.fillStyle = '#e8c426';
      ctx.fillRect(x - 1, y - 9, 3, 1);
      ctx.fillRect(x, y - 10, 1, 2);
      break;

    case 'pipe':
      if (isUp) return;
      ctx.fillStyle = '#5c3b28';
      ctx.fillRect(x + 1 + fx, y - 2, 3, 1);
      ctx.fillRect(x + 3 + fx, y - 3, 1, 2);
      break;

    // --- CHEST / TORSO ---
    case 'red_tie':
      if (isUp) return;
      ctx.fillStyle = '#c42b2b';
      ctx.fillRect(x + fx, y, 1, 4);
      break;

    case 'bat_emblem':
      if (isUp) return;
      ctx.fillStyle = '#e8c426';
      ctx.fillRect(x - 1 + fx, y + 1, 3, 2);
      ctx.fillStyle = '#14161c';
      ctx.fillRect(x + fx, y + 1, 1, 1);
      break;

    case 'spider_emblem':
      if (isUp) return;
      ctx.fillStyle = '#14161c';
      ctx.fillRect(x + fx, y + 1, 1, 2);
      ctx.fillRect(x - 1 + fx, y + 1, 3, 1);
      break;

    case 'sun_emblem':
      if (isUp) return;
      ctx.fillStyle = '#e8b826';
      ctx.fillRect(x - 1 + fx, y + 1, 3, 3);
      ctx.fillStyle = '#c44b24';
      ctx.fillRect(x + fx, y + 2, 1, 1);
      break;

    case 'arc_reactor':
      if (isUp) return;
      ctx.fillStyle = '#7de2ff';
      ctx.fillRect(x - 1 + fx, y + 1, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + fx, y + 1, 1, 1);
      break;

    case 'green_scarf':
      ctx.fillStyle = '#1c7a42';
      ctx.fillRect(x - 2, y - 1, 5, 2);
      if (!isUp) {
        ctx.fillStyle = '#c8cfd6';
        ctx.fillRect(x + 1 + fx, y + 1, 1, 2);
      }
      break;

    case 'gold_collar':
      ctx.fillStyle = '#e8c426';
      ctx.fillRect(x - 3, y - 1, 2, 2);
      ctx.fillRect(x + 2, y - 1, 2, 2);
      break;

    case 'gold_epaulettes':
      ctx.fillStyle = '#e8c426';
      ctx.fillRect(x - 4, y, 2, 1);
      ctx.fillRect(x + 3, y, 2, 1);
      break;

    case 'blood_spatter':
      if (isUp) return;
      ctx.fillStyle = '#9e1b1b';
      ctx.fillRect(x - 2 + fx, y + 1, 1, 1);
      ctx.fillRect(x + 1 + fx, y + 2, 2, 1);
      ctx.fillRect(x - 1 + fx, y + 3, 1, 1);
      break;

    case 'pauldron':
      ctx.fillStyle = '#7a828f';
      ctx.fillRect(x - 4, y - 1, 3, 2);
      ctx.fillStyle = '#b8c0cc';
      ctx.fillRect(x - 4, y - 1, 2, 1);
      break;

    // --- HANDS / ARMS ---
    case 'metal_arm':
      ctx.fillStyle = '#9aa3b0';
      ctx.fillRect(x - 4, y + 1, 2, 4);
      ctx.fillStyle = '#dce2eb';
      ctx.fillRect(x - 4, y + 1, 1, 2);
      break;

    case 'white_glove':
      ctx.fillStyle = '#f2f4f7';
      ctx.fillRect(x + 3, y + 3, 2, 2);
      break;

    case 'red_gloves':
      ctx.fillStyle = '#c42b2b';
      ctx.fillRect(x - 4, y + 3, 2, 2);
      ctx.fillRect(x + 3, y + 3, 2, 2);
      break;

    case 'mittens':
      ctx.fillStyle = '#7a634e';
      ctx.fillRect(x - 4, y + 3, 2, 2);
      ctx.fillRect(x + 3, y + 3, 2, 2);
      ctx.fillStyle = '#e0d6c8';
      ctx.fillRect(x - 4, y + 3, 1, 1);
      ctx.fillRect(x + 3, y + 3, 1, 1);
      break;
  }
}

  Sim.CODEX_WARDROBE = CODEX_WARDROBE;
  Sim.drawCodexAccent = drawCodexAccent;
})();