// src/appearances.js — Sim.Appearances: Heritable lookBits Genetics & Modular 64x64 Paper-Doll Portrait Compositor
window.Sim = window.Sim || {};

(() => {
  'use strict';

  // --- PACKED 32-BIT lookBits LAYOUT ---
  // bits  0..2 : skin       (0..5)  6 natural skin tones
  // bits  3..5 : hairColor  (0..7)  8 family hair colors
  // bits  6..9 : hairStyle  (0..11) 12 distinct silhouettes
  // bits 10..12: facialHair (0..5)  6 styles (0=clean, 1=stubble, 2=mustache, 3=goatee, 4=full, 5=forked)
  // bits 13..15: eyeColor   (0..4)  5 eye hues
  // bits 16..17: faceShape  (0..3)  4 jaw/face profiles
  // bits 18..19: browNose   (0..3)  4 brow/nose profiles
  // bit  20    : freckles   (0..1)
  // bit  21    : isFemale   (0..1)

  // [base, hi, shad, outline]
  const SKIN_PALETTES = [
    ['#f0d0b8', '#fae2cf', '#cf9f82', '#6b4735'], // 0: Fair porcelain
    ['#e5bc9c', '#f3d1b6', '#be8a68', '#5e3c2b'], // 1: Warm ivory
    ['#d5a47e', '#e7bd99', '#a9734f', '#523222'], // 2: Golden olive
    ['#bc855d', '#d39f77', '#8f5a38', '#442617'], // 3: Sun-kissed bronze
    ['#8d5a3b', '#aa7350', '#673c24', '#311a0e'], // 4: Deep chestnut
    ['#613b27', '#7c5038', '#432517', '#21110a']  // 5: Rich umber
  ];

  // [base, hi, shad]
  const HAIR_PALETTES = [
    ['#201e24', '#383440', '#121016'], // 0: Raven
    ['#36241b', '#52392b', '#20140f'], // 1: Dark espresso
    ['#5d3b26', '#7e5438', '#3e2517'], // 2: Warm chestnut
    ['#8f4024', '#b85b35', '#612714'], // 3: Copper-auburn
    ['#8f6a3b', '#b48a52', '#624624'], // 4: Honey-brown
    ['#c9a65d', '#e4c780', '#967638'], // 5: Flaxen blonde
    ['#6b6259', '#8e847a', '#48413a'], // 6: Ash-brown
    ['#6e2624', '#973b36', '#461515']  // 7: Dark red
  ];

  // Precomputed Elder iron-grey/silver blends preserving subtle hints of original family hue
  const HAIR_ELDER_PALETTES = [
    ['#8a8d96', '#b8bcc7', '#565963'], // 0: Raven -> slate silver
    ['#938d89', '#c2bcb7', '#5f5a56'], // 1: Espresso -> pewter
    ['#a29489', '#cfc2b7', '#6c6057'], // 2: Chestnut -> warm silver
    ['#ac8f83', '#d4b8aa', '#755b50'], // 3: Auburn -> rose-iron
    ['#afa08a', '#d8cbb6', '#776b59'], // 4: Honey -> sandy grey
    ['#cbc4b2', '#e8e2d3', '#968f7e'], // 5: Blonde -> pale flax-white
    ['#9e9a95', '#cbc7c2', '#696661'], // 6: Ash -> misty silver
    ['#9d8382', '#cab2b0', '#685251']  // 7: Dark red -> muted iron-red
  ];

  const EYE_COLORS = [
    '#5286b8', // 0: Slate blue
    '#4f8c5c', // 1: Forest green
    '#a67c37', // 2: Hazel-amber
    '#4a2e1f', // 3: Deep brown
    '#7b8896'  // 4: Steel grey
  ];

  // Flat zero-GC lookup tables for overworld pawn rendering
  const SKIN_BASE = SKIN_PALETTES.map(p => p[0]);
  const HAIR_BASE = HAIR_PALETTES.map(p => p[0]);
  const HAIR_ELDER = HAIR_ELDER_PALETTES.map(p => p[0]);

  const CALLING_TUNIC = Object.create(null);
  CALLING_TUNIC['Watchman']      = '#3b526e';
  CALLING_TUNIC['Hunter']        = '#4a5a3a';
  CALLING_TUNIC['Blacksmith']    = '#4a3731';
  CALLING_TUNIC['Alchemist']     = '#235a58';
  CALLING_TUNIC['Hearth Priest'] = '#5d4a6e';
  CALLING_TUNIC['Gravetender']   = '#2f323a';
  CALLING_TUNIC['Mason']         = '#5c5852';
  CALLING_TUNIC['Cultivator']    = '#4c6340';
  CALLING_TUNIC['Tavernkeep']    = '#734828';
  CALLING_TUNIC['Provisioner']   = '#70583a';
  CALLING_TUNIC['Sleuth']        = '#363b52';
  CALLING_TUNIC['Healer']        = '#2f5e53';
  CALLING_TUNIC['Grove Tender']  = '#3b5c43';
  CALLING_TUNIC['Drifter']       = '#544a42';
  CALLING_TUNIC['Villager']      = '#5a5047';
  CALLING_TUNIC['Youth']         = '#5e564a';

  // --- NAME-TO-GENDER CLASSIFIER ---
  const FEMALE_NAMES = Object.create(null);
  const FEMALE_LIST = [
    'Elara', 'Iris', 'Lyra', 'Maren', 'Talia', 'Wren', 'Yara', 'Cora', 'Greta', 'Ivy', 'Kira',
    'Astrid', 'Brigid', 'Dagmar', 'Edda', 'Eira', 'Enid', 'Freya', 'Giselle', 'Hester', 'Ingrid',
    'Isolde', 'Linnea', 'Maeve', 'Miriam', 'Morwen', 'Nadia', 'Nyx', 'Odette', 'Orla', 'Petra',
    'Revna', 'Rhian', 'Runa', 'Sabine', 'Sable', 'Selene', 'Seren', 'Sigrid', 'Sylvi', 'Tamsin',
    'Valka', 'Vesper', 'Ysolde', 'Aeliana', 'Agnes', 'Ailith', 'Alva', 'Aveline', 'Bodil',
    'Branwen', 'Camille', 'Carys', 'Cyra', 'Deirdre', 'Edith', 'Elin', 'Elowen', 'Elys', 'Estrid',
    'Farah', 'Fianna', 'Frida', 'Gerda', 'Gudrun', 'Gunnvor', 'Gwyneth', 'Heida', 'Helga', 'Hilda',
    'Hildur', 'Ida', 'Kari', 'Katla', 'Kelda', 'Laelia', 'Leocadia', 'Liv', 'Lovisa', 'Magda',
    'Malin', 'Marenna', 'Matilda', 'Melisende', 'Mildred', 'Moira', 'Morag', 'Nanna', 'Nessa',
    'Nora', 'Oda', 'Olwen', 'Ragna', 'Ragnhild', 'Rigmor', 'Rosamund', 'Saffron', 'Saga', 'Salome',
    'Samira', 'Signe', 'Siobhan', 'Skadi', 'Solveig', 'Sorcha', 'Sunniva', 'Sybil', 'Thyra',
    'Tove', 'Turid', 'Una', 'Unni', 'Valdis', 'Vedis', 'Willa', 'Winifred', 'Ylva', 'Yrsa', 'Zora',
    'Lark', 'Bryn', 'Aria', 'Clara', 'Elena', 'Flora', 'Helena', 'Juno', 'Luna', 'Mara', 'Sera'
  ];
  for (let i = 0; i < FEMALE_LIST.length; i++) {
    FEMALE_NAMES[FEMALE_LIST[i].toLowerCase()] = true;
  }

  const MALE_EXCEPTIONS = Object.create(null);
  const MALE_EXC_LIST = ['ezra', 'joshua', 'sasha', 'nikita', 'mika', 'jona', 'jonah', 'elijah', 'isaiah', 'luca', 'noah', 'seba', 'tobia'];
  for (let i = 0; i < MALE_EXC_LIST.length; i++) MALE_EXCEPTIONS[MALE_EXC_LIST[i]] = true;

  const MALE_NAMES = Object.create(null);
  const MALE_LIST = [
    'Alder', 'Corin', 'Dael', 'Fenn', 'Garrick', 'Hollis', 'Joren', 'Kael', 'Nolan', 'Orin', 'Perrin',
    'Rowan', 'Soren', 'Vane', 'Zev', 'Ash', 'Bram', 'Dorian', 'Flint', 'Hale', 'Jude', 'Alaric',
    'Baird', 'Beren', 'Caelen', 'Calder', 'Cassian', 'Cedric', 'Darian', 'Draven', 'Eamon', 'Edric',
    'Eldon', 'Emrys', 'Evander', 'Faelan', 'Galen', 'Gideon', 'Gunnar', 'Hadrian', 'Halvar', 'Idris',
    'Jorik', 'Kaelen', 'Kieran', 'Leif', 'Linden', 'Lorcan', 'Lucian', 'Magnus', 'Malakor', 'Merek',
    'Niall', 'Osric', 'Oswin', 'Phelan', 'Ragnar', 'Ronan', 'Rook', 'Silas', 'Stellan', 'Thane',
    'Theron', 'Torin', 'Tormund', 'Ulric', 'Wulfric', 'Wystan', 'Yorick', 'Aelfric', 'Ansel', 'Arden',
    'Arne', 'Arvid', 'Asbjorn', 'Athel', 'Audun', 'Balder', 'Balthazar', 'Bastian', 'Beorn', 'Bertram',
    'Birger', 'Borin', 'Brand', 'Breccan', 'Cadoc', 'Cathal', 'Cerdic', 'Ciaran', 'Colm', 'Conall',
    'Corvus', 'Dagr', 'Declan', 'Drystan', 'Dunstan', 'Eadgar', 'Eadric', 'Ebbe', 'Egil', 'Einar',
    'Eirik', 'Elric', 'Enda', 'Erlend', 'Erling', 'Esben', 'Ewan', 'Eyvind', 'Falk', 'Fenris',
    'Fergus', 'Finnian', 'Fionn', 'Folke', 'Freyr', 'Frode', 'Garth', 'Gavin', 'Gethin', 'Godfrey',
    'Godwin', 'Gorm', 'Grim', 'Guthrie', 'Hakon', 'Halden', 'Halldor', 'Harald', 'Hawthorn', 'Henrik',
    'Hereward', 'Holger', 'Hrolf', 'Hugin', 'Ivar', 'Ivor', 'Jakob', 'Jarl', 'Jarvis', 'Jonas',
    'Jorah', 'Jorin', 'Kaspar', 'Kenric', 'Ketil', 'Kjell', 'Knut', 'Krag', 'Kristen', 'Laird',
    'Leifur', 'Lief', 'Lochlan', 'Lothar', 'Ludvig', 'Maddock', 'Malkin', 'Marius', 'Mirek', 'Mordecai',
    'Morgan', 'Munin', 'Nils', 'Njord', 'Oddvar', 'Odin', 'Olaf', 'Olav', 'Olen', 'Orm', 'Orvar',
    'Osmund', 'Oswald', 'Otis', 'Ottar', 'Ove', 'Padraig', 'Raimund', 'Ralf', 'Randolph', 'Rasmus',
    'Raoul', 'Reidar', 'Rhys', 'Roald', 'Roar', 'Roderick', 'Roland', 'Rory', 'Runar', 'Rupert',
    'Sander', 'Seamus', 'Seward', 'Sigmund', 'Sigurd', 'Sindre', 'Stig', 'Storm', 'Sturla', 'Svend',
    'Sverre', 'Taran', 'Tarek', 'Tarkin', 'Teague', 'Tiernan', 'Torben', 'Tristan', 'Trygve', 'Tybalt',
    'Uffe', 'Valdemar', 'Vali', 'Varg', 'Vemund', 'Viggo', 'Vilhelm', 'Vitus', 'Walden', 'Warden',
    'Wayland', 'Wilfred', 'Wolfram', 'Yngvar', 'Zander'
  ];
  for (let i = 0; i < MALE_LIST.length; i++) {
    MALE_NAMES[MALE_LIST[i].toLowerCase()] = true;
  }

  function getGenderForName(rawName) {
    if (!rawName) return 'M';
    const base = String(rawName).trim().split(/\s+/)[0].replace(/[^A-Za-z]/g, '').toLowerCase();
    if (!base) return 'M';
    if (Sim.NAME_GENDER_MAP && (Sim.NAME_GENDER_MAP[base] === 'F' || Sim.NAME_GENDER_MAP[base] === 'M')) {
      return Sim.NAME_GENDER_MAP[base];
    }
    if (FEMALE_NAMES[base]) return 'F';
    if (MALE_NAMES[base] || MALE_EXCEPTIONS[base]) return 'M';
    if (/(ia|ra|na|la|eth|wyn|dis|rid|hild|run|sa|yn|a)$/.test(base) && !/(ric|mund|bald|ard|ord|ulf|olf|gar|sten|var|dor|nar|ik)$/.test(base)) {
      return 'F';
    }
    return 'M';
  }

  function isFemaleName(rawName) {
    return getGenderForName(rawName) === 'F';
  }

  // --- PACK / UNPACK HELPERS ---
  function packLookBits(f) {
    const skin       = ((f.skin | 0) % 6 + 6) % 6;
    const hairColor  = ((f.hairColor | 0) % 8 + 8) % 8;
    const hairStyle  = ((f.hairStyle | 0) % 12 + 12) % 12;
    const isFemale   = f.isFemale ? 1 : 0;
    const facialHair = isFemale ? 0 : (((f.facialHair | 0) % 6 + 6) % 6);
    const eyeColor   = ((f.eyeColor | 0) % 5 + 5) % 5;
    const faceShape  = ((f.faceShape | 0) % 4 + 4) % 4;
    const browNose   = ((f.browNose | 0) % 4 + 4) % 4;
    const freckles   = f.freckles ? 1 : 0;
    return (
      (skin & 0x7) |
      ((hairColor & 0x7) << 3) |
      ((hairStyle & 0xF) << 6) |
      ((facialHair & 0x7) << 10) |
      ((eyeColor & 0x7) << 13) |
      ((faceShape & 0x3) << 16) |
      ((browNose & 0x3) << 18) |
      ((freckles & 0x1) << 20) |
      ((isFemale & 0x1) << 21)
    ) >>> 0;
  }

  function unpackLookBits(bits, out = null) {
    const b = bits >>> 0;
    const skinRaw = b & 0x7;
    const hairCRaw = (b >>> 3) & 0x7;
    const hairSRaw = (b >>> 6) & 0xF;
    const facialRaw = (b >>> 10) & 0x7;
    const eyeRaw = (b >>> 13) & 0x7;
    const faceRaw = (b >>> 16) & 0x3;
    const browRaw = (b >>> 18) & 0x3;
    const freckles = (b >>> 20) & 0x1;
    const isFemale = (b >>> 21) & 0x1;
    const target = out || {};
    target.skin = skinRaw < 6 ? skinRaw : (skinRaw % 6);
    target.hairColor = hairCRaw & 7;
    target.hairStyle = hairSRaw < 12 ? hairSRaw : (hairSRaw % 12);
    target.facialHair = isFemale ? 0 : (facialRaw < 6 ? facialRaw : (facialRaw % 6));
    target.eyeColor = eyeRaw < 5 ? eyeRaw : (eyeRaw % 5);
    target.faceShape = faceRaw;
    target.browNose = browRaw;
    target.freckles = freckles;
    target.isFemale = isFemale;
    return target;
  }

  const MALE_STYLES = [0, 1, 2, 3, 4, 5, 6];
  const FEMALE_STYLES = [6, 7, 8, 9, 10, 11, 3, 4];

  function rollFacialHair(r) {
    // 0: clean 35%, 1: stubble 20%, 2: mustache 12%, 3: goatee 10%, 4: full beard 16%, 5: forked 7%
    if (r < 0.35) return 0;
    if (r < 0.55) return 1;
    if (r < 0.67) return 2;
    if (r < 0.77) return 3;
    if (r < 0.93) return 4;
    return 5;
  }

  function sanitizeLookBitsForGender(bits, isFemale) {
    const fem = isFemale ? 1 : 0;
    const u = unpackLookBits(bits >>> 0);
    if (fem) {
      u.isFemale = 1;
      u.facialHair = 0;
      if (u.hairStyle <= 2) {
        u.hairStyle = FEMALE_STYLES[u.hairStyle % FEMALE_STYLES.length];
      }
    } else {
      u.isFemale = 0;
    }
    return packLookBits(u);
  }

  function rollLookBits(name, rng = Math.random, explicitIsFemale = null) {
    const isFemale = (explicitIsFemale !== null && explicitIsFemale !== undefined)
      ? Boolean(explicitIsFemale)
      : isFemaleName(name);
    const pool = isFemale ? FEMALE_STYLES : MALE_STYLES;
    const hairStyle = pool[Math.floor(rng() * pool.length)];
    const skin = Math.floor(rng() * 6);
    const hairColor = Math.floor(rng() * 8);
    const facialHair = isFemale ? 0 : rollFacialHair(rng());
    const eyeColor = Math.floor(rng() * 5);
    const faceShape = Math.floor(rng() * 4);
    const browNose = Math.floor(rng() * 4);
    const freckles = rng() < 0.22 ? 1 : 0;
    return packLookBits({
      skin, hairColor, hairStyle, facialHair, eyeColor, faceShape, browNose, freckles, isFemale
    });
  }

  function deriveLegacyLookBits(id, name) {
    const str = String(name || 'Villager');
    let h = ((id | 0) * 2654435761) >>> 0;
    for (let i = 0; i < str.length; i++) {
      h = (((h << 5) - h) + str.charCodeAt(i)) >>> 0;
    }
    let s = (h ^ 0x9e3779b9) >>> 0;
    const seeded = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    return rollLookBits(name, seeded);
  }

  function inheritSlot(valA, valB, maxVal, rng) {
    const r = rng();
    if (r < 0.45) return valA;
    if (r < 0.90) return valB;
    return Math.floor(rng() * maxVal);
  }

  function inheritLookBits(parentA, parentB, childIsFemale = false, rng = Math.random) {
    const bitsA = (parentA && typeof parentA === 'object') ? (parentA.lookBits >>> 0) : (parentA >>> 0);
    const bitsB = (parentB && typeof parentB === 'object') ? (parentB.lookBits >>> 0) : (parentB >>> 0);
    const a = unpackLookBits(bitsA);
    const b = unpackLookBits(bitsB);
    const fem = Boolean(childIsFemale);

    const skin = inheritSlot(a.skin, b.skin, 6, rng);
    const hairColor = inheritSlot(a.hairColor, b.hairColor, 8, rng);
    const eyeColor = inheritSlot(a.eyeColor, b.eyeColor, 5, rng);
    const faceShape = inheritSlot(a.faceShape, b.faceShape, 4, rng);
    const browNose = inheritSlot(a.browNose, b.browNose, 4, rng);
    const freckles = rng() < 0.45 ? a.freckles : (rng() < 0.90 / 0.55 ? b.freckles : (rng() < 0.22 ? 1 : 0));

    // Hair style: ~45% A, ~45% B, ~10% mutation (biasing slightly toward same-sex parent while preserving family silhouettes)
    const rS = rng();
    let hairStyle;
    if (a.isFemale !== b.isFemale) {
      const sameP = (fem ? (a.isFemale ? a : b) : (!a.isFemale ? a : b));
      const otherP = sameP === a ? b : a;
      if (rS < 0.62) hairStyle = sameP.hairStyle;
      else if (rS < 0.90) hairStyle = otherP.hairStyle;
      else {
        const pool = fem ? FEMALE_STYLES : MALE_STYLES;
        hairStyle = pool[Math.floor(rng() * pool.length)];
      }
    } else {
      if (rS < 0.45) hairStyle = a.hairStyle;
      else if (rS < 0.90) hairStyle = b.hairStyle;
      else {
        const pool = fem ? FEMALE_STYLES : MALE_STYLES;
        hairStyle = pool[Math.floor(rng() * pool.length)];
      }
    }

    let facialHair = 0;
    if (!fem) {
      const maleP = !a.isFemale ? a : (!b.isFemale ? b : a);
      const otherP = maleP === a ? b : a;
      const rF = rng();
      if (rF < 0.72) facialHair = maleP.facialHair;
      else if (rF < 0.86) facialHair = otherP.facialHair;
      else facialHair = rollFacialHair(rng());
    }

    return packLookBits({
      skin, hairColor, hairStyle, facialHair, eyeColor, faceShape, browNose, freckles, isFemale: fem
    });
  }

  // --- HELPER: READ TRAIT ON LIVE NPC OR FROZEN SNAPSHOT ---
  function subjectHasTrait(subj, traitId) {
    if (!subj || !traitId) return false;
    if (typeof subj.hasTrait === 'function') return Boolean(subj.hasTrait(traitId));
    if (subj.traitSet && subj.traitSet[traitId]) return true;
    const arr = subj.traits;
    if (Array.isArray(arr)) {
      for (let i = 0; i < arr.length; i++) if (arr[i] === traitId) return true;
    }
    return false;
  }

  function hexShift(hex, amt) {
    if (!hex || typeof hex !== 'string' || hex[0] !== '#' || hex.length !== 7) return hex || '#5a5047';
    const r = Math.max(0, Math.min(255, parseInt(hex.slice(1, 3), 16) + amt));
    const g = Math.max(0, Math.min(255, parseInt(hex.slice(3, 5), 16) + amt));
    const b = Math.max(0, Math.min(255, parseInt(hex.slice(5, 7), 16) + amt));
    return `rgb(${r},${g},${b})`;
  }

  function getPortraitSignature(subject, opts = null) {
    if (!subject) return 'none';
    const o = opts || {};
    const bits = (subject.lookBits >>> 0) || deriveLegacyLookBits(subject.id || 0, subject.name || '');
    const scars = Math.max(0, Math.min(3, (subject.battleScars | 0)));
    const stage = (typeof subject.getStage === 'function') ? subject.getStage() : (subject.stage || 'Adult');
    const ageB = (stage === 'Elder' || stage === 'elder') ? Math.min(4, Math.floor(Math.max(0, (subject.ageDays || 70) - 70) / 8)) : 0;
    const calling = subject.geniusRole || subject.calling || 'Villager';
    const tool = subject.tool || 'none';
    const armor = subject.armor || 'none';
    const maxHp = Math.max(1, subject.maxHp || 100);
    const injured = ((subject.hp !== undefined ? subject.hp : maxHp) < maxHp * 0.45) ? 1 : 0;
    const ff = subject.forensicFlags || o.forensicFlags || null;
    const bloodied = ((subject.bloodiedTimer || 0) > 0 || (ff && ff.bloodied)) ? 1 : 0;
    const soot = ((subject.sootHandsTimer || 0) > 0 || (ff && ff.soot)) ? 1 : 0;
    const snow = (o.inSnow || (ff && ff.snow) || ((subject.warmth !== undefined ? subject.warmth : 80) < 28)) ? 1 : 0;
    const clan = o.clanColor || subject.clanColor || '';
    const council = o.councilRole || subject.councilRole || '';
    const status = (subject.isImprisoned ? 'P' : '') + (subject.isExiled ? 'E' : '') + (subject.isCondemned ? 'C' : '');
    const hBucket = o.hour !== undefined ? ((o.hour >= 20 || o.hour < 6) ? 'N' : ((o.hour >= 17 || o.hour < 8) ? 'D' : 'Y')) : 'Y';
    const tStr = Array.isArray(subject.traits) ? subject.traits.join(',') : '';
    const ind = o.isIndoors ? 1 : 0;
    const guestId = subject.specialGuestId || '';
    return `${bits}|${scars}|${stage}|${ageB}|${calling}|${tool}|${armor}|${injured}|${bloodied}|${soot}|${snow}|${clan}|${council}|${status}|${hBucket}|${ind}|${guestId}|${tStr}`;
  }

  // --- BLEND TWO HEX COLORS ---
  function mixHex(h1, h2, t) {
    if (!h1 || h1[0] !== '#' || h1.length !== 7) return h2;
    if (!h2 || h2[0] !== '#' || h2.length !== 7) return h1;
    const r = Math.round(parseInt(h1.slice(1, 3), 16) * (1 - t) + parseInt(h2.slice(1, 3), 16) * t);
    const g = Math.round(parseInt(h1.slice(3, 5), 16) * (1 - t) + parseInt(h2.slice(3, 5), 16) * t);
    const b = Math.round(parseInt(h1.slice(5, 7), 16) * (1 - t) + parseInt(h2.slice(5, 7), 16) * t);
    return `rgb(${r},${g},${b})`;
  }

  function blendHairColor(hairIdx, isElder, ageDays) {
    const base = HAIR_PALETTES[hairIdx] || HAIR_PALETTES[1];
    if (!isElder) return base;
    const elder = HAIR_ELDER_PALETTES[hairIdx] || HAIR_ELDER_PALETTES[1];
    const amt = Math.max(0.32, Math.min(0.95, 0.32 + Math.max(0, (ageDays || 70) - 70) * 0.028));
    return [
      mixHex(base[0], elder[0], amt),
      mixHex(base[1], elder[1], amt),
      mixHex(base[2], elder[2], amt)
    ];
  }

  // --- 64x64 PIXEL-ART PAPER-DOLL BUST COMPOSITOR ---
  function px(ctx, x, y, w, h, col) {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  }

  function drawToolBehindShoulder(ctx, tool) {
    if (!tool || tool === 'none') return;
    if (tool === 'iron_blade') {
      // Pommel, hilt & angled steel blade resting behind right shoulder
      px(ctx, 43, 35, 3, 20, '#334155');
      px(ctx, 45, 22, 4, 24, '#cbd5e1');
      px(ctx, 46, 22, 1, 23, '#f8fafc');
      px(ctx, 44, 20, 4, 3, '#e2e8f0');
      px(ctx, 45, 19, 2, 2, '#f8fafc');
      px(ctx, 42, 45, 10, 2, '#d97706');
      px(ctx, 46, 47, 2, 5, '#5c2d0e');
    } else if (tool === 'iron_axe') {
      px(ctx, 47, 18, 2, 34, '#6b3e1f');
      px(ctx, 46, 18, 1, 34, '#451a03');
      px(ctx, 48, 15, 7, 10, '#94a3b8');
      px(ctx, 51, 14, 5, 12, '#cbd5e1');
      px(ctx, 55, 15, 1, 10, '#f8fafc');
      px(ctx, 46, 18, 4, 3, '#334155');
    } else if (tool === 'stone_axe') {
      px(ctx, 47, 19, 2, 33, '#784824');
      px(ctx, 46, 19, 1, 33, '#451a03');
      px(ctx, 48, 17, 6, 8, '#64748b');
      px(ctx, 50, 16, 4, 9, '#94a3b8');
      px(ctx, 46, 19, 4, 3, '#d97706');
    } else if (tool === 'wood_club') {
      px(ctx, 48, 24, 3, 28, '#6b3e1f');
      px(ctx, 46, 17, 6, 10, '#784824');
      px(ctx, 47, 16, 4, 11, '#925c32');
      px(ctx, 45, 22, 8, 2, '#334155');
    } else if (tool === 'fishing_rod') {
      px(ctx, 49, 12, 2, 42, '#925c32');
      px(ctx, 50, 12, 1, 42, '#b47c4a');
      px(ctx, 51, 13, 1, 18, '#e2e8f0');
    }
  }

  function drawBackHair(ctx, style, hc, isChild) {
    const base = hc[0];
    const shad = hc[2];
    const topY = isChild ? 17 : 13;
    if (style === 6) {
      // Shoulder-length waves
      px(ctx, 18, topY + 12, 5, 20, shad);
      px(ctx, 41, topY + 12, 5, 20, shad);
      px(ctx, 19, topY + 13, 3, 18, base);
      px(ctx, 42, topY + 13, 3, 18, base);
    } else if (style === 7 || style === 11) {
      // Long flowing waves
      px(ctx, 17, topY + 10, 6, 26, shad);
      px(ctx, 41, topY + 10, 6, 26, shad);
      px(ctx, 18, topY + 11, 4, 24, base);
      px(ctx, 42, topY + 11, 4, 24, base);
      px(ctx, 20, topY + 26, 24, 10, shad);
    } else if (style === 8) {
      // Twin braids behind shoulders
      px(ctx, 18, topY + 14, 4, 24, shad);
      px(ctx, 42, topY + 14, 4, 24, shad);
      for (let by = 0; by < 20; by += 4) {
        px(ctx, 19, topY + 15 + by, 2, 3, base);
        px(ctx, 43, topY + 15 + by, 2, 3, base);
      }
      px(ctx, 18, topY + 35, 4, 2, '#d97706');
      px(ctx, 42, topY + 35, 4, 2, '#d97706');
    } else if (style === 9) {
      // High braided bun silhouette behind crown
      px(ctx, 26, topY - 4, 12, 6, shad);
      px(ctx, 27, topY - 3, 10, 4, base);
    } else if (style === 10) {
      // Half-up crown braid drapes down back
      px(ctx, 18, topY + 12, 5, 22, shad);
      px(ctx, 41, topY + 12, 5, 22, shad);
      px(ctx, 19, topY + 13, 3, 20, base);
      px(ctx, 42, topY + 13, 3, 20, base);
    } else if (style === 5) {
      // Warrior topknot tail
      px(ctx, 28, topY - 5, 8, 6, shad);
      px(ctx, 29, topY - 4, 6, 4, base);
      px(ctx, 28, topY - 1, 8, 2, '#92400e');
    }
  }

  function drawCallingOutfit(ctx, calling, tunicBase, torsoX, torsoY, torsoW, torsoH, armor, clanColor, councilRole, isExiled, isImprisoned, isBloodied, isSooty) {
    const hi = hexShift(tunicBase, 22);
    const sh = hexShift(tunicBase, -26);
    const out = '#0b1019';

    // Outer shoulder silhouette + 1px dark contour
    px(ctx, torsoX - 1, torsoY + 1, torsoW + 2, torsoH, out);
    px(ctx, torsoX + 2, torsoY - 1, torsoW - 4, torsoH + 2, out);
    px(ctx, torsoX, torsoY + 2, torsoW, torsoH, tunicBase);
    px(ctx, torsoX + 3, torsoY, torsoW - 6, torsoH + 2, tunicBase);

    // Subtle 3-tone torso shading
    px(ctx, torsoX + 1, torsoY + 2, 5, torsoH - 1, hi);
    px(ctx, torsoX + torsoW - 6, torsoY + 2, 5, torsoH - 1, sh);
    px(ctx, torsoX + 10, torsoY + 2, torsoW - 20, torsoH, sh);
    px(ctx, torsoX + 12, torsoY + 3, torsoW - 24, torsoH - 1, tunicBase);

    // Calling-specific layers & silhouette details
    switch (calling) {
      case 'Watchman':
        // Studded brigandine chest + steel pauldrons
        px(ctx, torsoX + 4, torsoY + 4, torsoW - 8, torsoH - 4, '#2d3748');
        px(ctx, torsoX, torsoY + 1, 9, 7, '#64748b');
        px(ctx, torsoX + torsoW - 9, torsoY + 1, 9, 7, '#64748b');
        px(ctx, torsoX + 1, torsoY + 1, 7, 2, '#94a3b8');
        px(ctx, torsoX + torsoW - 8, torsoY + 1, 7, 2, '#94a3b8');
        for (let sy = 6; sy < torsoH - 1; sy += 4) {
          px(ctx, torsoX + 8, torsoY + sy, 2, 2, '#cbd5e1');
          px(ctx, torsoX + torsoW - 10, torsoY + sy, 2, 2, '#cbd5e1');
        }
        break;
      case 'Hunter':
        // Fur-collared woodland cloak + russet baldric
        px(ctx, torsoX + 1, torsoY, torsoW - 2, 5, '#64594d');
        px(ctx, torsoX + 2, torsoY + 1, torsoW - 4, 3, '#8b7d6b');
        px(ctx, torsoX + 6, torsoY + 4, 4, torsoH - 3, '#9a3412');
        px(ctx, torsoX + 7, torsoY + 4, 2, torsoH - 3, '#c2410c');
        break;
      case 'Blacksmith':
        // Heavy leather forge apron + iron rivets + soot dusting
        px(ctx, torsoX + 6, torsoY + 3, torsoW - 12, torsoH - 2, '#451a03');
        px(ctx, torsoX + 8, torsoY + 4, torsoW - 16, torsoH - 3, '#5c2d0e');
        px(ctx, torsoX + 6, torsoY + 3, 2, 2, '#f59e0b');
        px(ctx, torsoX + torsoW - 8, torsoY + 3, 2, 2, '#f59e0b');
        px(ctx, torsoX + 10, torsoY + 9, 8, 5, 'rgba(15,23,42,0.45)');
        break;
      case 'Alchemist':
        // High teal-slate collar + potion bandolier with glass vials
        px(ctx, torsoX + 5, torsoY - 2, torsoW - 10, 6, '#134e4a');
        px(ctx, torsoX + 7, torsoY - 1, torsoW - 14, 4, '#0f766e');
        px(ctx, torsoX + 6, torsoY + 5, 18, 3, '#451a03');
        px(ctx, torsoX + 8, torsoY + 4, 3, 5, '#2dd4bf');
        px(ctx, torsoX + 13, torsoY + 6, 3, 5, '#f59e0b');
        px(ctx, torsoX + 18, torsoY + 8, 3, 5, '#f472b6');
        break;
      case 'Hearth Priest':
        // Embroidered white/gold stole vestments
        px(ctx, torsoX + 8, torsoY, torsoW - 16, 4, '#f8fafc');
        px(ctx, torsoX + 9, torsoY + 3, 4, torsoH - 2, '#d97706');
        px(ctx, torsoX + torsoW - 13, torsoY + 3, 4, torsoH - 2, '#d97706');
        px(ctx, torsoX + 10, torsoY + 5, 2, torsoH - 5, '#fbbf24');
        px(ctx, torsoX + torsoW - 12, torsoY + 5, 2, torsoH - 5, '#fbbf24');
        break;
      case 'Gravetender':
        // Dark weathered mantle + silver lantern clasp
        px(ctx, torsoX - 1, torsoY, torsoW + 2, 6, '#1e2028');
        px(ctx, torsoX + 1, torsoY + 1, torsoW - 2, 4, '#2d313d');
        px(ctx, torsoX + (torsoW >> 1) - 2, torsoY + 4, 4, 4, '#94a3b8');
        px(ctx, torsoX + (torsoW >> 1) - 1, torsoY + 5, 2, 2, '#e2e8f0');
        break;
      case 'Mason':
        // Heavy stone-work harness + pale stone-dust apron
        px(ctx, torsoX + 7, torsoY + 2, 3, torsoH - 1, '#78350f');
        px(ctx, torsoX + torsoW - 10, torsoY + 2, 3, torsoH - 1, '#78350f');
        px(ctx, torsoX + 9, torsoY + 8, torsoW - 18, torsoH - 7, '#cbd5e1');
        px(ctx, torsoX + 11, torsoY + 10, torsoW - 22, torsoH - 9, '#94a3b8');
        break;
      case 'Cultivator':
        // Woven earth-toned vest + emerald seed clasp
        px(ctx, torsoX + 6, torsoY + 2, torsoW - 12, torsoH - 1, '#3f6212');
        px(ctx, torsoX + 11, torsoY + 2, torsoW - 22, torsoH - 1, '#d6c5a3');
        px(ctx, torsoX + (torsoW >> 1) - 2, torsoY + 6, 4, 4, '#10b981');
        break;
      case 'Tavernkeep':
        // Rolled linen shirt sleeves + warm amber apron
        px(ctx, torsoX + 2, torsoY + 2, 6, torsoH - 2, '#e7e5e4');
        px(ctx, torsoX + torsoW - 8, torsoY + 2, 6, torsoH - 2, '#e7e5e4');
        px(ctx, torsoX + 7, torsoY + 5, torsoW - 14, torsoH - 4, '#b45309');
        px(ctx, torsoX + 9, torsoY + 6, torsoW - 18, torsoH - 5, '#d97706');
        break;
      case 'Provisioner':
        // Layered wool scarf wrap
        px(ctx, torsoX + 4, torsoY, torsoW - 8, 6, '#92400e');
        px(ctx, torsoX + 6, torsoY + 1, torsoW - 12, 4, '#b45309');
        px(ctx, torsoX + 8, torsoY + 5, 5, 9, '#d97706');
        break;
      case 'Sleuth':
        // Dark investigator greatcoat lapels
        px(ctx, torsoX + 3, torsoY - 1, torsoW - 6, 6, '#1e293b');
        px(ctx, torsoX + 5, torsoY + 2, 6, torsoH - 2, '#334155');
        px(ctx, torsoX + torsoW - 11, torsoY + 2, 6, torsoH - 2, '#334155');
        px(ctx, torsoX + (torsoW >> 1) - 1, torsoY + 4, 2, torsoH - 4, '#94a3b8');
        break;
      case 'Healer':
        // Linen scarf + emerald herb cross
        px(ctx, torsoX + 7, torsoY + 1, torsoW - 14, 4, '#e2e8f0');
        px(ctx, torsoX + (torsoW >> 1) - 1, torsoY + 7, 3, 7, '#34d399');
        px(ctx, torsoX + (torsoW >> 1) - 3, torsoY + 9, 7, 3, '#34d399');
        break;
      case 'Grove Tender':
        // Forester wrap + leaf pin
        px(ctx, torsoX + 5, torsoY + 1, torsoW - 10, 4, '#14532d');
        px(ctx, torsoX + torsoW - 11, torsoY + 5, 4, 4, '#86efac');
        break;
      default:
        // Homespun laced neckline
        px(ctx, torsoX + (torsoW >> 1) - 3, torsoY + 1, 6, 3, '#292524');
        px(ctx, torsoX + (torsoW >> 1) - 1, torsoY + 4, 2, 4, '#a8a29e');
        break;
    }

    // Armor overlay if equipped
    if (armor === 'iron_mail') {
      px(ctx, torsoX, torsoY + 2, 6, 6, '#cbd5e1');
      px(ctx, torsoX + torsoW - 6, torsoY + 2, 6, 6, '#cbd5e1');
      px(ctx, torsoX + 1, torsoY + 3, 4, 2, '#f1f5f9');
    } else if (armor === 'leather_jerkin' && calling !== 'Watchman' && calling !== 'Blacksmith') {
      px(ctx, torsoX + 6, torsoY + 4, torsoW - 12, torsoH - 4, 'rgba(120, 53, 15, 0.72)');
    }

    // Clan trim clasp / diagonal accent
    if (clanColor && clanColor !== '#64748b') {
      px(ctx, torsoX + 4, torsoY + 2, 5, 3, clanColor);
      px(ctx, torsoX + 5, torsoY + 3, 3, 1, '#f8fafc');
    }

    // Council regalia sash + gold/silver medallion
    if (councilRole === 'Reeve' || councilRole === 'Warden' || councilRole === 'Steward') {
      const medal = councilRole === 'Reeve' ? '#fbbf24' : (councilRole === 'Steward' ? '#e2e8f0' : '#f97316');
      px(ctx, torsoX + 6, torsoY + 2, 4, torsoH - 1, medal);
      px(ctx, torsoX + (torsoW >> 1) - 3, torsoY + 7, 6, 5, '#0b1019');
      px(ctx, torsoX + (torsoW >> 1) - 2, torsoY + 8, 4, 3, medal);
      px(ctx, torsoX + (torsoW >> 1) - 1, torsoY + 8, 2, 1, '#fef9c3');
    }

    // Outcast ragged cloak collar / Prisoner iron shackle collar
    if (isImprisoned) {
      px(ctx, torsoX + 9, torsoY + 2, torsoW - 18, 3, '#94a3b8');
      px(ctx, torsoX + 11, torsoY + 2, torsoW - 22, 1, '#e2e8f0');
      px(ctx, torsoX + (torsoW >> 1) - 2, torsoY + 5, 4, 4, '#64748b');
    } else if (isExiled) {
      px(ctx, torsoX, torsoY, torsoW, 4, '#3f3f46');
      px(ctx, torsoX + 2, torsoY + 1, torsoW - 4, 2, '#52525b');
    }

    // Forensic blood spatter on collar/shoulder
    if (isBloodied) {
      px(ctx, torsoX + 5, torsoY + 4, 4, 3, '#b91c1c');
      px(ctx, torsoX + 6, torsoY + 5, 3, 2, '#ef4444');
      px(ctx, torsoX + torsoW - 11, torsoY + 7, 3, 4, '#991b1b');
      px(ctx, torsoX + 12, torsoY + 3, 2, 2, '#dc2626');
    }

    // Wildfire / Arson soot smudges on shoulders
    if (isSooty) {
      px(ctx, torsoX + 2, torsoY + 3, 5, 4, 'rgba(15,23,42,0.68)');
      px(ctx, torsoX + torsoW - 8, torsoY + 5, 6, 4, 'rgba(15,23,42,0.62)');
    }
  }

  function drawFrontHair(ctx, style, hc, isChild) {
    const base = hc[0];
    const hi = hc[1];
    const shad = hc[2];
    const topY = isChild ? 16 : 12;
    const crownW = isChild ? 20 : 22;
    const leftX = (64 - crownW) >> 1;

    // Common crown base contour
    px(ctx, leftX - 1, topY, crownW + 2, 6, '#0b1019');
    px(ctx, leftX, topY + 1, crownW, 6, base);
    px(ctx, leftX + 2, topY + 1, crownW - 6, 2, hi);
    px(ctx, leftX + 1, topY + 5, crownW - 2, 2, shad);

    switch (style) {
      case 0: // Cropped short
        px(ctx, leftX - 1, topY + 4, 3, 7, base);
        px(ctx, leftX + crownW - 2, topY + 4, 3, 7, base);
        break;
      case 1: // Side-parted
        px(ctx, leftX - 1, topY + 4, 3, 8, base);
        px(ctx, leftX + crownW - 2, topY + 4, 3, 8, base);
        px(ctx, leftX + 2, topY + 5, 11, 3, base);
        px(ctx, leftX + 14, topY + 1, 2, 5, shad);
        break;
      case 2: // Windswept
        px(ctx, leftX - 2, topY + 1, 5, 6, base);
        px(ctx, leftX + crownW - 3, topY - 1, 5, 7, base);
        px(ctx, leftX + 3, topY + 4, 14, 3, hi);
        px(ctx, leftX - 1, topY + 5, 3, 8, shad);
        break;
      case 3: // Swept bangs
        px(ctx, leftX - 1, topY + 4, 4, 9, base);
        px(ctx, leftX + crownW - 3, topY + 4, 4, 9, base);
        px(ctx, leftX + 2, topY + 6, 15, 3, base);
        px(ctx, leftX + 4, topY + 6, 8, 2, hi);
        break;
      case 4: // Curly crop
        px(ctx, leftX - 2, topY + 2, 4, 8, shad);
        px(ctx, leftX + crownW - 2, topY + 2, 4, 8, shad);
        px(ctx, leftX + 1, topY - 1, 5, 4, base);
        px(ctx, leftX + 8, topY - 2, 6, 4, hi);
        px(ctx, leftX + 15, topY - 1, 5, 4, base);
        break;
      case 5: // Warrior topknot (crown shaved/pulled tight)
        px(ctx, leftX + 2, topY + 1, crownW - 4, 5, shad);
        px(ctx, leftX + 4, topY + 1, crownW - 8, 3, base);
        px(ctx, leftX + 7, topY - 4, 8, 5, base);
        px(ctx, leftX + 8, topY - 4, 5, 2, hi);
        break;
      case 6: // Shoulder waves framing face
        px(ctx, leftX - 2, topY + 4, 4, 16, base);
        px(ctx, leftX + crownW - 2, topY + 4, 4, 16, base);
        px(ctx, leftX - 1, topY + 6, 2, 12, hi);
        px(ctx, leftX + crownW - 1, topY + 6, 2, 12, shad);
        break;
      case 7: // Long waves parted center
        px(ctx, leftX - 2, topY + 4, 4, 20, base);
        px(ctx, leftX + crownW - 2, topY + 4, 4, 20, base);
        px(ctx, leftX + 1, topY + 5, 7, 3, hi);
        px(ctx, leftX + crownW - 8, topY + 5, 7, 3, base);
        break;
      case 8: // Twin braids framing cheeks
        px(ctx, leftX - 2, topY + 4, 4, 18, base);
        px(ctx, leftX + crownW - 2, topY + 4, 4, 18, base);
        px(ctx, leftX + 2, topY + 5, 6, 3, hi);
        px(ctx, leftX + crownW - 8, topY + 5, 6, 3, base);
        break;
      case 9: // High braided bun
        px(ctx, leftX - 1, topY + 4, 3, 9, base);
        px(ctx, leftX + crownW - 2, topY + 4, 3, 9, base);
        px(ctx, 27, topY - 5, 10, 6, base);
        px(ctx, 29, topY - 4, 5, 2, hi);
        break;
      case 10: // Half-up crown braid
        px(ctx, leftX - 2, topY + 4, 4, 14, base);
        px(ctx, leftX + crownW - 2, topY + 4, 4, 14, base);
        for (let bx = 0; bx < 16; bx += 4) {
          px(ctx, leftX + 3 + bx, topY + 3, 3, 2, hi);
        }
        break;
      case 11: // Side-swept long
        px(ctx, leftX - 2, topY + 4, 4, 22, base);
        px(ctx, leftX + crownW - 2, topY + 4, 4, 14, shad);
        px(ctx, leftX + 2, topY + 5, 16, 4, base);
        px(ctx, leftX + 4, topY + 5, 10, 2, hi);
        break;
    }
  }

  function drawFacialHair(ctx, fhStyle, hc, jawBottomY) {
    if (!fhStyle || fhStyle <= 0) return;
    const base = hc[0];
    const hi = hc[1];
    const shad = hc[2];
    const y = jawBottomY;
    if (fhStyle === 1) {
      // Light stubble speckles
      px(ctx, 24, y - 5, 1, 1, shad); px(ctx, 27, y - 3, 1, 1, shad); px(ctx, 30, y - 2, 1, 1, shad);
      px(ctx, 33, y - 2, 1, 1, shad); px(ctx, 36, y - 3, 1, 1, shad); px(ctx, 39, y - 5, 1, 1, shad);
      px(ctx, 26, y - 4, 1, 1, shad); px(ctx, 29, y - 1, 6, 1, 'rgba(30,24,20,0.35)');
    } else if (fhStyle === 2) {
      // Full mustache
      px(ctx, 27, y - 7, 10, 2, base);
      px(ctx, 26, y - 6, 3, 2, shad);
      px(ctx, 35, y - 6, 3, 2, shad);
      px(ctx, 29, y - 7, 5, 1, hi);
    } else if (fhStyle === 3) {
      // Goatee + mustache
      px(ctx, 27, y - 7, 10, 2, base);
      px(ctx, 29, y - 3, 6, 5, base);
      px(ctx, 30, y - 2, 4, 3, hi);
      px(ctx, 29, y + 1, 6, 1, shad);
    } else if (fhStyle === 4) {
      // Full thick beard
      px(ctx, 22, y - 8, 20, 12, shad);
      px(ctx, 23, y - 7, 18, 10, base);
      px(ctx, 25, y - 5, 14, 6, base);
      px(ctx, 26, y - 7, 12, 2, hi);
      px(ctx, 29, y - 4, 6, 2, '#1e1612'); // parted mouth shadow
      px(ctx, 26, y + 2, 12, 2, shad);
    } else if (fhStyle === 5) {
      // Forked braided beard
      px(ctx, 22, y - 8, 20, 10, shad);
      px(ctx, 23, y - 7, 18, 8, base);
      px(ctx, 25, y + 1, 5, 6, base);
      px(ctx, 34, y + 1, 5, 6, base);
      px(ctx, 26, y + 5, 3, 2, '#d97706');
      px(ctx, 35, y + 5, 3, 2, '#d97706');
      px(ctx, 29, y - 4, 6, 2, '#1e1612');
    }
  }

  function drawPortrait(ctx, x, y, size, subject, opts = null) {
    if (!ctx || !subject || size <= 0) return;
    const o = opts || {};
    const bits = (subject.lookBits >>> 0) || deriveLegacyLookBits(subject.id || 0, subject.name || '');
    const lk = unpackLookBits(bits);
    const skin = SKIN_PALETTES[lk.skin] || SKIN_PALETTES[1];
    const stage = (typeof subject.getStage === 'function') ? subject.getStage() : (subject.stage || 'Adult');
    const isChild = stage === 'Child' || stage === 'child';
    const isElder = stage === 'Elder' || stage === 'elder';
    const ageDays = typeof subject.ageDays === 'number' ? subject.ageDays : (isElder ? 76 : (isChild ? 6 : 28));
    const hc = blendHairColor(lk.hairColor, isElder, ageDays);
    const eyeCol = EYE_COLORS[lk.eyeColor] || EYE_COLORS[3];
    const calling = subject.geniusRole || subject.calling || (isChild ? 'Youth' : 'Villager');
    const clanColor = o.clanColor || subject.clanColor || '';
    const councilRole = o.councilRole || subject.councilRole || '';
    const tool = subject.tool || 'none';
    const armor = subject.armor || 'none';
    const maxHp = Math.max(1, subject.maxHp || 100);
    const hp = subject.hp !== undefined ? subject.hp : maxHp;
    const injured = hp < maxHp * 0.45;
    const ff = subject.forensicFlags || o.forensicFlags || null;
    const isBloodied = Boolean((subject.bloodiedTimer || 0) > 0 || (ff && ff.bloodied));
    const isSooty = Boolean((subject.sootHandsTimer || 0) > 0 || (ff && ff.soot));
    const inSnow = Boolean(o.inSnow || (ff && ff.snow) || ((subject.warmth !== undefined ? subject.warmth : 80) < 28));
    const scars = Math.max(0, Math.min(3, (subject.battleScars | 0)));

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 64, size / 64);
    ctx.imageSmoothingEnabled = false;

    // 1. Backdrop & Weather / Time-of-Day Rim
    const hour = o.hour !== undefined ? o.hour : 12;
    const isNight = hour >= 20 || hour < 6;
    const isDusk = !isNight && (hour >= 17 || hour < 8);
    let bgTop = '#1c2434';
    let bgBot = '#0f1622';
    if (o.isIndoors) {
      bgTop = '#2f2018';
      bgBot = '#1a120e';
    } else if (isNight) {
      bgTop = '#0e1424';
      bgBot = '#070a12';
    } else if (isDusk) {
      bgTop = '#2e2230';
      bgBot = '#161321';
    } else if (inSnow) {
      bgTop = '#243447';
      bgBot = '#141e2b';
    }
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, bgTop);
    grad.addColorStop(1, bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    // Subtle warm hearth halo or cool moonlight rim
    if (o.isIndoors) {
      px(ctx, 10, 8, 44, 48, 'rgba(251, 146, 60, 0.08)');
      px(ctx, 16, 14, 32, 36, 'rgba(253, 186, 116, 0.07)');
    } else if (isNight) {
      px(ctx, 8, 4, 48, 22, 'rgba(147, 197, 253, 0.07)');
    }
    // Inner vignette frame
    const frameCol = (councilRole === 'Reeve' || councilRole === 'Warden' || councilRole === 'Steward')
      ? 'rgba(251, 191, 36, 0.55)'
      : (clanColor && clanColor !== '#64748b' ? clanColor : '#334155');
    ctx.strokeStyle = frameCol;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 62, 62);

    // 1b. Route through Mana Seed layered portrait when enabled & loaded (seamless procedural fallback)
    const useMsPortrait = !(Sim.App && Sim.App.spriteVillagers === false) && Sim.Sprites && typeof Sim.Sprites.drawNpcPortrait === 'function';
    if (useMsPortrait && Sim.Sprites.drawNpcPortrait(ctx, subject, 2, 2, 60, o.world || (Sim.App && Sim.App.world) || null)) {
      if (isBloodied) {
        px(ctx, 48, 46, 7, 7, '#b91c1c');
        px(ctx, 49, 47, 5, 4, '#ef4444');
      }
      if (subject.alive === false) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
        ctx.fillRect(2, 2, 60, 60);
        px(ctx, 46, 6, 10, 9, '#cbd5e1');
        px(ctx, 48, 9, 2, 2, '#0f172a');
        px(ctx, 52, 9, 2, 2, '#0f172a');
      }
      ctx.restore();
      return;
    }

    // 2. Equipped Tool / Weapon behind shoulder
    drawToolBehindShoulder(ctx, tool);

    // 3. Back Hair Layer for long/braided silhouettes
    drawBackHair(ctx, lk.hairStyle, hc, isChild);

    // 4. Trait-adjusted Body Build & Calling Attire
    const isBroad = !isChild && (subjectHasTrait(subject, 'iron_hide') || subjectHasTrait(subject, 'brawler'));
    const isLean = isChild || subjectHasTrait(subject, 'ascetic') || subjectHasTrait(subject, 'fleet_footed');
    const torsoW = isChild ? 30 : (isBroad ? 44 : (isLean ? 34 : 38));
    const torsoH = isChild ? 16 : 21;
    const torsoX = (64 - torsoW) >> 1;
    const torsoY = isChild ? 46 : 42;
    const tunicBase = CALLING_TUNIC[calling] || subject.color || '#5a5047';

    drawCallingOutfit(
      ctx, calling, tunicBase, torsoX, torsoY, torsoW, torsoH,
      armor, clanColor, councilRole,
      Boolean(subject.isExiled), Boolean(subject.isImprisoned),
      isBloodied, isSooty
    );

    // 5. Neck, Ears & Face/Jaw Shape
    const neckY = isChild ? 41 : 37;
    px(ctx, 27, neckY, 10, 8, skin[2]);
    px(ctx, 28, neckY + 1, 8, 6, skin[0]);
    px(ctx, 27, neckY, 10, 2, skin[3]); // chin cast shadow

    const headTopY = isChild ? 20 : 16;
    const headH = isChild ? 20 : 23;
    const faceW = isChild ? 20 : (lk.faceShape === 1 ? 22 : (lk.faceShape === 2 ? 18 : 20));
    const faceX = (64 - faceW) >> 1;
    const jawBottomY = headTopY + headH;

    // Ears
    px(ctx, faceX - 2, headTopY + 9, 3, 6, skin[3]);
    px(ctx, faceX - 1, headTopY + 10, 2, 4, skin[2]);
    px(ctx, faceX + faceW - 1, headTopY + 9, 3, 6, skin[3]);
    px(ctx, faceX + faceW - 1, headTopY + 10, 2, 4, skin[0]);

    // Head outline + base skin fill by faceShape
    px(ctx, faceX - 1, headTopY, faceW + 2, headH - 2, skin[3]);
    if (lk.faceShape === 1) {
      // Broad square jaw
      px(ctx, faceX - 1, headTopY + headH - 4, faceW + 2, 5, skin[3]);
      px(ctx, faceX, headTopY + 1, faceW, headH - 1, skin[0]);
    } else if (lk.faceShape === 2) {
      // Angular narrow chin
      px(ctx, faceX + 1, headTopY + headH - 3, faceW - 2, 3, skin[3]);
      px(ctx, faceX + 3, headTopY + headH - 1, faceW - 6, 2, skin[3]);
      px(ctx, faceX, headTopY + 1, faceW, headH - 3, skin[0]);
      px(ctx, faceX + 2, headTopY + headH - 2, faceW - 4, 2, skin[0]);
    } else if (lk.faceShape === 3) {
      // Soft rounded cheeks
      px(ctx, faceX, headTopY + headH - 3, faceW, 3, skin[3]);
      px(ctx, faceX + 2, headTopY + headH - 1, faceW - 4, 2, skin[3]);
      px(ctx, faceX, headTopY + 1, faceW, headH - 3, skin[0]);
      px(ctx, faceX + 1, headTopY + headH - 2, faceW - 2, 2, skin[0]);
    } else {
      // Classic oval
      px(ctx, faceX, headTopY + headH - 3, faceW, 3, skin[3]);
      px(ctx, faceX + 3, headTopY + headH - 1, faceW - 6, 2, skin[3]);
      px(ctx, faceX, headTopY + 1, faceW, headH - 3, skin[0]);
      px(ctx, faceX + 2, headTopY + headH - 2, faceW - 4, 2, skin[0]);
    }

    // 3-tone facial plane shading (forehead highlight, right cheek shadow)
    px(ctx, faceX + 2, headTopY + 2, faceW - 7, 5, skin[1]);
    px(ctx, faceX + faceW - 4, headTopY + 4, 4, headH - 8, skin[2]);
    px(ctx, faceX + 1, headTopY + 13, 3, 2, 'rgba(219, 108, 108, 0.24)'); // subtle cheek warmth
    px(ctx, faceX + faceW - 4, headTopY + 13, 3, 2, 'rgba(219, 108, 108, 0.20)');

    // Optional freckles across nose bridge & cheeks
    if (lk.freckles) {
      const fCol = skin[3];
      px(ctx, faceX + 3, headTopY + 12, 1, 1, fCol);
      px(ctx, faceX + 5, headTopY + 13, 1, 1, fCol);
      px(ctx, faceX + faceW - 4, headTopY + 12, 1, 1, fCol);
      px(ctx, faceX + faceW - 6, headTopY + 13, 1, 1, fCol);
    }

    // 6. Eyes, Brows, Nose & Trait Expressions
    const eyeY = headTopY + (isChild ? 9 : 10);
    const lEyeX = 26;
    const rEyeX = 35;
    const isStoic = subjectHasTrait(subject, 'stoic');
    const isVengeful = subjectHasTrait(subject, 'vengeful') || subjectHasTrait(subject, 'bloodthirsty');
    const isParanoid = subjectHasTrait(subject, 'paranoid');
    const isWarm = subjectHasTrait(subject, 'festive') || subjectHasTrait(subject, 'peacemaker') || subjectHasTrait(subject, 'caretaker');

    // Sclera + iris + pupil
    const eyeH = isParanoid ? 4 : 3;
    px(ctx, lEyeX, eyeY, 4, eyeH, '#f8fafc');
    px(ctx, rEyeX, eyeY, 4, eyeH, '#f8fafc');
    const pupilShift = isParanoid ? 0 : 1;
    px(ctx, lEyeX + pupilShift, eyeY + 1, 2, eyeH - 1, eyeCol);
    px(ctx, rEyeX + pupilShift, eyeY + 1, 2, eyeH - 1, eyeCol);
    px(ctx, lEyeX + pupilShift, eyeY + 1, 1, 1, '#0b1019');
    px(ctx, rEyeX + pupilShift, eyeY + 1, 1, 1, '#0b1019');
    px(ctx, lEyeX + pupilShift + 1, eyeY, 1, 1, '#ffffff');
    px(ctx, rEyeX + pupilShift + 1, eyeY, 1, 1, '#ffffff');

    // Brows (trait expression + browNose profile)
    const browCol = hc[2];
    const browThick = (isStoic || lk.browNose === 1) ? 2 : 1;
    if (isVengeful) {
      px(ctx, lEyeX - 1, eyeY - 2, 3, browThick, browCol);
      px(ctx, lEyeX + 2, eyeY - 1, 2, browThick, browCol);
      px(ctx, rEyeX, eyeY - 1, 2, browThick, browCol);
      px(ctx, rEyeX + 2, eyeY - 2, 3, browThick, browCol);
    } else if (isParanoid) {
      px(ctx, lEyeX - 1, eyeY - 3, 5, 1, browCol);
      px(ctx, rEyeX, eyeY - 3, 5, 1, browCol);
    } else if (lk.browNose === 2) {
      px(ctx, lEyeX - 1, eyeY - 2, 4, 1, browCol);
      px(ctx, rEyeX + 1, eyeY - 2, 4, 1, browCol);
    } else {
      px(ctx, lEyeX - 1, eyeY - 2, 5, browThick, browCol);
      px(ctx, rEyeX, eyeY - 2, 5, browThick, browCol);
    }

    // Nose profile
    const noseY = eyeY + 3;
    if (lk.browNose === 3) {
      px(ctx, 31, noseY, 2, 4, skin[2]);
      px(ctx, 32, noseY + 2, 2, 2, skin[3]);
    } else {
      px(ctx, 31, noseY + 1, 2, 2, skin[2]);
      px(ctx, 31, noseY + 3, 3, 1, skin[3]);
    }

    // Mouth expression
    const mouthY = jawBottomY - 5;
    if (isWarm) {
      px(ctx, 29, mouthY, 6, 1, '#7c3f34');
      px(ctx, 28, mouthY - 1, 1, 1, '#7c3f34');
      px(ctx, 35, mouthY - 1, 1, 1, '#7c3f34');
    } else if (isVengeful) {
      px(ctx, 29, mouthY, 6, 1, '#6b2f28');
      px(ctx, 28, mouthY + 1, 1, 1, '#6b2f28');
      px(ctx, 35, mouthY + 1, 1, 1, '#6b2f28');
    } else {
      px(ctx, 29, mouthY, 6, 1, '#7c473b');
    }

    // Elder subtle crow's-feet wrinkles
    if (isElder) {
      px(ctx, lEyeX - 2, eyeY + 2, 2, 1, skin[2]);
      px(ctx, rEyeX + 4, eyeY + 2, 2, 1, skin[2]);
      px(ctx, 28, headTopY + 5, 8, 1, skin[2]);
    }

    // Facial hair (adult/elder males only; suppressed on Youth and females)
    if (!isChild && !lk.isFemale && lk.facialHair > 0) {
      drawFacialHair(ctx, lk.facialHair, hc, jawBottomY);
    }

    // Front hair silhouette
    drawFrontHair(ctx, lk.hairStyle, hc, isChild);

    // 7. Battle Scars, Injury Bandage, Blood, Soot & Frost Tells
    if (scars >= 1) {
      // Diagonal scar across right brow/cheek
      px(ctx, 36, eyeY - 3, 1, 2, '#991b1b');
      px(ctx, 37, eyeY - 1, 1, 2, '#fca5a5');
      px(ctx, 37, eyeY + 2, 1, 3, '#b91c1c');
    }
    if (scars >= 2) {
      // Horizontal nose-bridge / cheek scar
      px(ctx, 25, eyeY + 4, 4, 1, '#b91c1c');
      px(ctx, 26, eyeY + 5, 3, 1, '#fecaca');
    }
    if (scars >= 3) {
      // Veteran jaw slash
      px(ctx, 23, jawBottomY - 6, 1, 3, '#7f1d1d');
      px(ctx, 24, jawBottomY - 4, 1, 2, '#fca5a5');
    }

    if (injured) {
      // Visible cheek bruise + linen head bandage wrap
      px(ctx, faceX + 2, eyeY + 3, 4, 3, 'rgba(88, 28, 135, 0.55)');
      px(ctx, faceX, headTopY + 2, faceW, 4, '#f1f5f9');
      px(ctx, faceX + 1, headTopY + 3, faceW - 2, 2, '#cbd5e1');
      px(ctx, faceX + faceW - 7, headTopY + 3, 3, 2, '#b91c1c');
    }

    if (isSooty) {
      // Faint charcoal smudge on cheek
      px(ctx, faceX + 3, eyeY + 5, 4, 2, 'rgba(15, 23, 42, 0.45)');
    }

    if (isBloodied) {
      // Tiny speck on cheek/chin matching active murder evidence
      px(ctx, faceX + faceW - 5, jawBottomY - 7, 2, 2, '#dc2626');
    }

    if (inSnow) {
      // Crisp white snow flecks on shoulders/hair + cold breath wisp
      px(ctx, torsoX + 2, torsoY + 1, 3, 1, '#f8fafc');
      px(ctx, torsoX + 6, torsoY + 2, 2, 1, '#e0f2fe');
      px(ctx, torsoX + torsoW - 6, torsoY + 1, 3, 1, '#f8fafc');
      px(ctx, 27, headTopY + 1, 2, 1, '#f8fafc');
      px(ctx, 35, headTopY + 2, 2, 1, '#e0f2fe');
      px(ctx, 35, mouthY - 1, 4, 2, 'rgba(224, 242, 254, 0.55)');
      px(ctx, 38, mouthY - 2, 3, 2, 'rgba(224, 242, 254, 0.35)');
    }

    // Pulled-up hood accent for Outcast / Gravetender
    if (subject.isExiled || calling === 'Gravetender') {
      const hoodCol = calling === 'Gravetender' ? '#1e2028' : '#3f3f46';
      px(ctx, faceX - 3, headTopY - 3, faceW + 6, 4, hoodCol);
      px(ctx, faceX - 3, headTopY, 3, headH - 2, hoodCol);
      px(ctx, faceX + faceW, headTopY, 3, headH - 2, hoodCol);
    }

    ctx.restore();
  }

  // =========================================================================
  // v2.2.0b: CHRONICLE STAGE — Snapshots, Backdrops & Fire Emblem Choreography
  // =========================================================================

  function captureSnapshot(npc, extra = null) {
    if (!npc) return null;
    const ex = extra || {};
    const w = ex.world || null;
    const stageRaw = (typeof npc.getStage === 'function') ? npc.getStage() : (npc.stage || 'Adult');
    const stage = (stageRaw === 'Elder' || stageRaw === 'elder') ? 'Elder' : ((stageRaw === 'Child' || stageRaw === 'child') ? 'Child' : 'Adult');
    const fac = (w && typeof npc.getFactionInfo === 'function')
      ? npc.getFactionInfo(w)
      : { name: npc.clanName || npc.faction || 'Unaligned', color: npc.clanColor || '#64748b' };
    const councilRole = ex.councilRole || ((w && w.getCouncilTitle) ? w.getCouncilTitle(npc.id) : (npc.councilRole || ''));
    const maxHp = Math.max(1, npc.maxHp || 100);
    const hpNow = npc.hp !== undefined ? Math.max(0, Math.round(npc.hp)) : maxHp;
    const hpBefore = ex.hpBefore !== undefined ? Math.max(0, Math.round(ex.hpBefore)) : hpNow;
    const hpAfter = ex.hpAfter !== undefined ? Math.max(0, Math.round(ex.hpAfter)) : hpNow;
    const ff = ex.forensicFlags || {};
    const tileHere = (w && w.inBounds && w.inBounds(npc.x, npc.y) && w.grid && w.grid[npc.y]) ? w.grid[npc.y][npc.x] : null;
    const snowDusted = ff.snowDusted !== undefined
      ? Boolean(ff.snowDusted)
      : Boolean(w && w.weather === 'Snow' && (!tileHere || !tileHere.isIndoors));

    const isFemSnap = (npc.isFemale !== undefined) ? (npc.isFemale ? 1 : 0) : (isFemaleName(npc.name) ? 1 : 0);
    const rawSnapLook = (npc.lookBits >>> 0) || deriveLegacyLookBits(npc.id || 0, npc.name || '');

    return {
      id: npc.id || 0,
      name: String(npc.name || 'Villager'),
      isFemale: isFemSnap,
      lookBits: sanitizeLookBitsForGender(rawSnapLook, isFemSnap),
      battleScars: Math.max(0, Math.min(3, npc.battleScars | 0)),
      stage,
      ageDays: Math.round((npc.ageDays || (stage === 'Elder' ? 76 : (stage === 'Child' ? 6 : 28))) * 10) / 10,
      calling: String(npc.calling || (stage === 'Child' ? 'Youth' : 'Villager')),
      geniusRole: String(npc.geniusRole || ''),
      color: String(npc.color || '#64748b'),
      clanName: String(fac.name || 'Unaligned'),
      clanColor: String(fac.color || '#64748b'),
      councilRole: String(councilRole || ''),
      tool: String(npc.tool || 'none'),
      weaponUsed: String(ex.weaponUsed || npc.tool || 'none'),
      armor: String(npc.armor || 'none'),
      hpBefore,
      hpAfter,
      maxHp,
      warmth: Math.round(npc.warmth !== undefined ? npc.warmth : 80),
      isExiled: Boolean(npc.isExiled),
      isImprisoned: Boolean(npc.isImprisoned || ff.inIrons),
      isCondemned: Boolean(npc.isCondemned),
      specialGuestId: String(npc.specialGuestId || ''),
      traits: Array.isArray(npc.traits) ? npc.traits.slice(0, 8) : [],
      forensicFlags: {
        bloodied: Boolean(ff.bloodied !== undefined ? ff.bloodied : (npc.bloodiedTimer || 0) > 0),
        soot: Boolean(ff.soot !== undefined ? ff.soot : (npc.sootHandsTimer || 0) > 0),
        bandaged: Boolean(ff.bandaged !== undefined ? ff.bandaged : hpAfter < maxHp * 0.45 && hpAfter > 0),
        snowDusted,
        inIrons: Boolean(ff.inIrons || npc.isImprisoned),
        inStocks: Boolean(ff.inStocks || npc.inPillory)
      }
    };
  }


  Sim.Appearances = {
    SKIN_PALETTES,
    HAIR_PALETTES,
    HAIR_ELDER_PALETTES,
    EYE_COLORS,
    SKIN_BASE,
    HAIR_BASE,
    HAIR_ELDER,
    CALLING_TUNIC,
    getGenderForName,
    isFemaleName,
    sanitizeLookBitsForGender,
    packLookBits,
    unpackLookBits,
    rollLookBits,
    deriveLegacyLookBits,
    inheritLookBits,
    subjectHasTrait,
    hexShift,
    blendHairColor,
    getPortraitSignature,
    drawPortrait,
    captureSnapshot
  };
})();
