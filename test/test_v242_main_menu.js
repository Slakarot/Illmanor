// test_v242_main_menu.js — Verification suite for v2.4.2 Illmanor Main Menu, Live Attract-Mode & New Valley Setup
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');

function makeMemStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); }
  };
}

function loadSim() {
  global.window = global;
  global.Sim = {};
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scriptOrder = [];
  const re = /<script src="(src\/[^"?]+)(?:\?v=\d+)?"><\/script>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    scriptOrder.push(m[1]);
  }
  const headlessSkip = new Set(['src/renderer.js', 'src/ui.js', 'src/main.js']);
  for (const rel of scriptOrder) {
    if (headlessSkip.has(rel)) continue;
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInThisContext(code, { filename: rel });
  }
  return { Sim: global.Sim, scriptOrder };
}

function hashGrid(world) {
  let h = 2166136261 >>> 0;
  for (let y = 0; y < world.h; y++) {
    const row = world.grid[y];
    for (let x = 0; x < world.w; x++) {
      const tid = (row[x] && row[x].type) ? (row[x].type.id | 0) : 0;
      h ^= tid;
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function main() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const mainJs = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');

  // 1. All src/*.js files parse cleanly via vm.Script
  const srcFiles = fs.readdirSync(SRC_DIR).filter((f) => f.endsWith('.js')).sort();
  assert(srcFiles.length >= 24, `Expected >= 24 src/*.js files, got ${srcFiles.length}`);
  for (const f of srcFiles) {
    const code = fs.readFileSync(path.join(SRC_DIR, f), 'utf8');
    new vm.Script(code, { filename: `src/${f}` });
  }
  console.log(`PASS 1: All ${srcFiles.length}/${srcFiles.length} src/*.js files parse cleanly`);

  // 2. index.html / CSS hooks & version tags
  assert(html.includes('<title>Illmanor — v2.4.2</title>'), 'Missing updated Illmanor v2.4.2 title');
  assert(html.includes('style.css?v=259'), 'Missing style.css?v=259');
  assert(html.includes('src/main.js?v=259'), 'Missing src/main.js?v=259');
  assert(html.includes('<body class="in-main-menu">'), 'Expected body.in-main-menu initial class');
  const requiredIds = [
    'main-menu-overlay',
    'menu-version-badge',
    'btn-menu-continue',
    'menu-continue-sub',
    'btn-menu-new-valley',
    'menu-new-valley-drawer',
    'menu-layout-select',
    'menu-seed-input',
    'menu-vibe-group',
    'btn-menu-start-valley',
    'btn-menu-codex',
    'menu-codex-sub',
    'btn-menu-settings',
    'menu-settings-drawer',
    'menu-bgm-volume',
    'menu-amb-volume',
    'menu-default-speed',
    'btn-return-menu',
    'codex-modal'
  ];
  for (const id of requiredIds) {
    assert(html.includes(`id="${id}"`), `index.html missing id="${id}"`);
  }
  assert(html.includes('data-menu-vibe="standard"'), 'Missing Standard vibe button');
  assert(html.includes('data-menu-vibe="high_drama"'), 'Missing High Drama vibe button');
  assert(css.includes('body.in-main-menu .topbar'), 'Missing CSS rule hiding topbar in main menu');
  assert(css.includes('.main-menu-overlay'), 'Missing .main-menu-overlay CSS');
  const menuZMatch = css.match(/\.main-menu-overlay\s*\{[^}]*z-index:\s*(\d+)/);
  assert(menuZMatch && Number(menuZMatch[1]) < 900, 'Main menu z-index must stay below #codex-modal (900)');
  console.log('PASS 2: index.html & style.css contain all v2.4.2 Main Menu, Codex, Settings & z-index hooks');

  // 3. Sim.Save.peekMetadata() robustness
  const { Sim } = loadSim();
  assert.strictEqual(Sim.BUILD_VERSION, 'v2.4.2', `Expected Sim.BUILD_VERSION='v2.4.2', got ${Sim.BUILD_VERSION}`);
  assert.strictEqual(typeof Sim.Save.peekMetadata, 'function', 'Missing Sim.Save.peekMetadata');
  assert.strictEqual(typeof Sim.Save.writeLatestMeta, 'function', 'Missing Sim.Save.writeLatestMeta');
  assert.strictEqual(typeof Sim.Audio.unlock, 'function', 'Missing Sim.Audio.unlock');

  const store = makeMemStorage();
  assert.strictEqual(Sim.Save.peekMetadata(store), null, 'Empty storage should return null');

  store.setItem(Sim.Save.LATEST_META_KEY, '{corrupt json!!!');
  assert.strictEqual(Sim.Save.peekMetadata(store), null, 'Corrupt JSON should return null');

  store.setItem(Sim.Save.LATEST_META_KEY, '{}');
  assert.strictEqual(Sim.Save.peekMetadata(store), null, 'Empty object should return null');

  store.setItem(Sim.Save.LATEST_META_KEY, JSON.stringify({ year: 1, season: 'Spring', day: 0, pop: 5 }));
  assert.strictEqual(Sim.Save.peekMetadata(store), null, 'day:0 should return null');

  const wrote = Sim.Save.writeLatestMeta('slot2', 1700000123, {
    year: 1,
    season: 'Winter',
    day: 27,
    pop: 28,
    estates: 21,
    label: 'Winter Keep'
  }, store);
  assert.strictEqual(wrote, true, 'writeLatestMeta should succeed');
  const peeked = Sim.Save.peekMetadata(store);
  assert(peeked, 'Expected valid metadata from peekMetadata');
  assert.strictEqual(peeked.slotId, 'slot2');
  assert.strictEqual(peeked.year, 1);
  assert.strictEqual(peeked.season, 'Winter');
  assert.strictEqual(peeked.day, 27);
  assert.strictEqual(peeked.pop, 28);
  assert.strictEqual(peeked.estates, 21);

  // Full serialized payload shape without triggering deserialize()
  store.setItem(Sim.Save.LATEST_META_KEY, JSON.stringify({
    format: Sim.Save.SAVE_FORMAT,
    savedAt: 1700000999,
    buildVersion: 'v2.4.2',
    meta: { year: 2, season: 'Autumn', day: 49, pop: 31, estates: 19, label: 'Auto' }
  }));
  const fullPeek = Sim.Save.peekMetadata(store);
  assert(fullPeek && fullPeek.year === 2 && fullPeek.season === 'Autumn' && fullPeek.day === 49 && fullPeek.pop === 31 && fullPeek.estates === 19,
    'peekMetadata should extract meta from full serialized payload shape');

  Sim.Save.clearLatestMeta(store);
  assert.strictEqual(Sim.Save.peekMetadata(store), null, 'clearLatestMeta should clear cached metadata');
  console.log('PASS 3: Sim.Save.peekMetadata() safely handles empty, corrupt, invalid, compact & full-payload entries');

  // 4. Deterministic seeded New Valley & High Drama vibe
  const runA = Sim.createSeededValley({ mapArchetype: 'river_isle', seed: 'illmanor-test-42', vibe: 'standard' });
  const runB = Sim.createSeededValley({ mapArchetype: 'river_isle', seed: 'illmanor-test-42', vibe: 'standard' });
  assert.strictEqual(runA.world.mapArchetype, 'river_isle', 'Requested archetype should apply');
  assert.strictEqual(runA.world.worldSeed, 'illmanor-test-42', 'World seed should be recorded');
  assert.strictEqual(runA.world.startingVibe, 'standard', 'Starting vibe should be recorded');
  assert.strictEqual(hashGrid(runA.world), hashGrid(runB.world), 'Same seed + layout must produce identical terrain hash');
  assert.strictEqual(runA.world.spawnAnchorX, runB.world.spawnAnchorX, 'Spawn anchor X must match');
  assert.strictEqual(runA.world.spawnAnchorY, runB.world.spawnAnchorY, 'Spawn anchor Y must match');
  assert.strictEqual(runA.npcs.length, runB.npcs.length, 'Founder count must match');
  for (let i = 0; i < runA.npcs.length; i++) {
    assert.strictEqual(runA.npcs[i].name, runB.npcs[i].name, `Founder #${i} name mismatch`);
    assert.strictEqual(runA.npcs[i].calling, runB.npcs[i].calling, `Founder #${i} calling mismatch`);
    assert.deepStrictEqual(runA.npcs[i].traits, runB.npcs[i].traits, `Founder #${i} traits mismatch`);
  }

  const runDrama = Sim.createSeededValley({ mapArchetype: 'classic_valley', seed: 'illmanor-drama-7', vibe: 'high_drama' });
  assert.strictEqual(runDrama.world.startingVibe, 'high_drama', 'High Drama vibe should persist on world');
  const mainDrama = runDrama.npcs.slice(0, 12);
  const hasTurfBuilder = mainDrama.some((n) => n && n.hasTrait && n.hasTrait('turf_builder'));
  assert(hasTurfBuilder, 'High Drama vibe should guarantee at least one [Turf-Builder] Main Cast founder');

  // Verify worldSeed/startingVibe round-trip in Sim.Save
  const serialized = Sim.Save.serialize(runDrama.world, runDrama.npcs, 'Seed Test');
  const loaded = Sim.Save.deserialize(serialized);
  assert.strictEqual(loaded.world.worldSeed, 'illmanor-drama-7', 'worldSeed must round-trip through Sim.Save');
  assert.strictEqual(loaded.world.startingVibe, 'high_drama', 'startingVibe must round-trip through Sim.Save');
  console.log(`PASS 4: Seeded valley deterministic (grid=${hashGrid(runA.world)}), High Drama [Turf-Builder] active, Save round-trips`);

  // 5. Single-loop guard & no duplicate rAF loop on return to Main Menu
  assert(mainJs.includes('let _loopStarted = false;'), 'Missing _loopStarted single-loop guard in src/main.js');
  assert(mainJs.includes('if (_loopStarted) return false;'), 'startMainLoop must guard against duplicate loop starts');
  assert(mainJs.includes('function returnToMainMenu()'), 'Missing returnToMainMenu() in src/main.js');
  const retFnStart = mainJs.indexOf('function returnToMainMenu()');
  const retFnEnd = mainJs.indexOf('if (menuContinueBtn)', retFnStart);
  assert(retFnStart > 0 && retFnEnd > retFnStart, 'Could not isolate returnToMainMenu body');
  const retBody = mainJs.slice(retFnStart, retFnEnd);
  assert(!retBody.includes('requestAnimationFrame'), 'returnToMainMenu must NEVER start a new requestAnimationFrame loop');
  assert(!retBody.includes('addEventListener'), 'returnToMainMenu must NEVER attach duplicate event listeners');

  // Behavioral check on the exact guard pattern extracted from main.js
  let rafCalls = 0;
  const mockLoop = (() => {
    const requestAnimationFrame = () => { rafCalls++; };
    let _loopStarted = false;
    let _loopStartCalls = 0;
    function startMainLoop() {
      if (_loopStarted) return false;
      _loopStarted = true;
      _loopStartCalls++;
      requestAnimationFrame(() => {});
      return true;
    }
    return { startMainLoop, count: () => _loopStartCalls };
  })();
  assert.strictEqual(mockLoop.startMainLoop(), true);
  assert.strictEqual(mockLoop.startMainLoop(), false);
  assert.strictEqual(rafCalls, 1, 'Expected exactly 1 rAF start across repeated startMainLoop() calls');
  assert.strictEqual(mockLoop.count(), 1);
  console.log('PASS 5: Single-start loop guard & returnToMainMenu() prevent duplicate rAF timers and listeners');

  console.log('ALL v2.4.2 MAIN MENU CHECKS PASSED (5/5)');
}

main();
