#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROOT, createSimContext, verifyAllScriptsParse } = require('./load_sim.js');

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add(...cls) { cls.forEach((c) => { if (c) set.add(c); }); },
    remove(...cls) { cls.forEach((c) => set.delete(c)); },
    contains(c) { return set.has(c); },
    toggle(c, force) {
      if (typeof force === 'boolean') {
        if (force) set.add(c); else set.delete(c);
        return force;
      }
      if (set.has(c)) { set.delete(c); return false; }
      set.add(c); return true;
    },
    toString() { return Array.from(set).join(' '); }
  };
}

function makeStubEl(tag = 'div', opts = {}) {
  const listeners = Object.create(null);
  const el = {
    tagName: tag.toUpperCase(),
    id: opts.id || '',
    className: opts.className || '',
    classList: makeClassList((opts.className || '').split(/\s+/).filter(Boolean)),
    style: {},
    dataset: opts.dataset || {},
    _innerHTML: '',
    get innerHTML() { return el._innerHTML; },
    set innerHTML(v) {
      el._innerHTML = String(v == null ? '' : v);
      if (el._innerHTML === '') el.children.length = 0;
    },
    textContent: '',
    title: '',
    value: '',
    checked: Boolean(opts.checked),
    disabled: false,
    children: [],
    parentElement: opts.parentElement || null,
    parentNode: opts.parentElement || null,
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener() {},
    dispatch(ev) {
      const arr = listeners[ev] || [];
      for (let i = 0; i < arr.length; i++) arr[i]({ target: el, stopPropagation() {}, preventDefault() {} });
    },
    setAttribute() {},
    getAttribute() { return ''; },
    appendChild(child) {
      if (child) {
        child.parentElement = el;
        child.parentNode = el;
        el.children.push(child);
      }
      return child;
    },
    prepend(child) {
      if (child) {
        child.parentElement = el;
        child.parentNode = el;
        el.children.unshift(child);
      }
      return child;
    },
    removeChild(child) {
      const idx = el.children.indexOf(child);
      if (idx !== -1) el.children.splice(idx, 1);
      return child;
    },
    get firstChild() { return el.children[0] || null; },
    get lastChild() { return el.children[el.children.length - 1] || null; },
    contains() { return false; },
    closest() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 300, height: 400 }; }
  };
  return el;
}

function main() {
  verifyAllScriptsParse();

  // Check 1: index.html & style.css
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const cat of ['crime', 'drama', 'life', 'season', 'build', 'blockers']) {
    assert.ok(html.includes(`data-chronicle-cat="${cat}"`), `index.html must include ${cat} checkbox`);
  }
  assert.ok(html.includes('<span>Build</span>'), 'index.html must label Build filter chip');
  const v354 = html.match(/\?v=354/g) || [];
  assert.ok(v354.length >= 33, `Expected >= 33 ?v=354 tags, got ${v354.length}`);
  assert.strictEqual((html.match(/\?v=353/g) || []).length, 0, 'No stale ?v=353 tags should remain');

  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(css.includes('.log-entry.build') && css.includes('#38bdf8'), 'style.css must style .log-entry.build in slate-blue');
  assert.ok(css.includes('.cat-build .cat-dot') && css.includes('#38bdf8'), 'style.css must style .cat-build .cat-dot in slate-blue');
  assert.ok(css.includes('.filter-chip.cat-build input[type="checkbox"]'), 'style.css must style Build checkbox accent');
  console.log('[PASS] Check 1: index.html 6 filter pills, ?v=353 tags & style.css .cat-build styles');

  // Check 2: Category routing & rot spam suppression
  const { ctx, Sim } = createSimContext(2026, { headless: true });
  assert.deepStrictEqual(
    Array.from(Sim.CHRONICLE_CATEGORIES),
    ['crime', 'drama', 'life', 'season', 'build', 'blockers'],
    'CHRONICLE_CATEGORIES must include build and blockers'
  );

  const buildSamples = [
    ['Alice built a wooden storage crate near camp (10,12).', 'build'],
    ['Bob fashioned a Wooden Club.', 'build'],
    ['Cara crafted a Stone Axe for faster harvesting and defense!', 'build'],
    ['Dan built a Timber Fishing Pier at (20,25).', 'build'],
    ['Eli set a Wicker Fish Trap at (21,25).', 'build'],
    ['Fay completed an enclosed Timber Cottage at (30,30)!', 'build'],
    ["Gabe's household completed a prestigious 2-room Stone Manor!", 'build'],
    ['GRAND TOWN HALL COMPLETED! Hana hung the civic doors & braziers at (50,50) — 11x7 stone chamber ready!', 'build'],
    ['CIVIC MEAD HALL OPENED! Ian hung the lanterns at (40,40) — safe brewing & evening fellowship begin!', 'build'],
    ["BOARDING HALL COMPLETE! Jan finished the Commoners' Boarding Hall!", 'build'],
    // Untagged fallback check
    ['Kip fashioned a Wooden Club.', ''],
    ['Lia completed an enclosed Timber Cottage at (12,12)!', ''],
    ['Max finished a Fishing Pier at (14,15).', '']
  ];
  for (const [text, rawCat] of buildSamples) {
    assert.strictEqual(Sim.classifyChronicleCategory(text, rawCat), 'build', `Expected 'build' for "${text}" (raw=${rawCat})`);
  }

  const lifeSamples = [
    ['Anya & Ben welcomed a child: Cael!', 'life'],
    ['Dora passed away peacefully of old age.', 'life'],
    ['Ewan taught Fay how to preserve berries.', 'life'],
    ['Gina & Hal courted, bonded and wed!', 'life'],
    ['CIVIC MILESTONE! First Hearth (+5 Civic Marks).', 'life']
  ];
  for (const [text, rawCat] of lifeSamples) {
    assert.strictEqual(Sim.classifyChronicleCategory(text, rawCat), 'life', `Expected 'life' for "${text}"`);
  }

  const world = new Sim.World();
  assert.strictEqual(world.addLog('Fresh berries rotted inside a wood crate at (12,14)!', 'build'), null, 'berry rot spam must stay suppressed');
  assert.strictEqual(world.addLog('Wood wall rotted apart at (10,10)', 'build'), null, 'wall rot spam must stay suppressed');
  const clubEntry = world.addLog('Bob fashioned a Wooden Club.', 'build');
  const townHallEntry = world.addLog('GRAND TOWN HALL COMPLETED! Hana hung the civic doors & braziers at (50,50)!', 'life');
  assert.strictEqual(clubEntry.category, 'build');
  // Explicit rawCategory='life' stays 'life', while npc_civic_build.js now emits 'build'.
  assert.strictEqual(townHallEntry.category, 'life');
  const civicSrc = fs.readFileSync(path.join(ROOT, 'src/npc_civic_build.js'), 'utf8');
  assert.ok(!civicSrc.includes("wasRepair ? 'build' : 'life'"), 'Mead Hall completion must pass build unconditionally');
  assert.ok(civicSrc.includes("stone chamber ready!`, 'build'"), 'Grand Town Hall completion must emit build category');
  console.log('[PASS] Check 2: Build vs Life routing, untagged fallback & rot spam suppression');

  // Check 3: Live UI Build filter & All toggle (checks all when any unchecked; unchecks all when all checked)
  const mockStore = Object.create(null);
  const allBtn = makeStubEl('button', { id: 'btn-chronicle-all', className: 'filter-chip cat-all' });
  const logEl = makeStubEl('div', { id: 'event-log' });
  const cats = ['crime', 'drama', 'life', 'season', 'build', 'blockers'];
  const checkboxes = cats.map((cat) => {
    const label = makeStubEl('label', { className: `filter-chip cat-${cat}` });
    const cb = makeStubEl('input', { dataset: { chronicleCat: cat }, checked: cat !== 'blockers', parentElement: label });
    label.appendChild(cb);
    return cb;
  });

  ctx.localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(mockStore, k) ? mockStore[k] : null; },
    setItem(k, v) { mockStore[k] = String(v); },
    removeItem(k) { delete mockStore[k]; }
  };
  ctx.innerWidth = 1440;
  ctx.innerHeight = 900;
  ctx.addEventListener = () => {};
  ctx.removeEventListener = () => {};
  ctx.document = {
    body: makeStubEl('body'),
    head: makeStubEl('head'),
    activeElement: null,
    createElement: (t) => makeStubEl(t),
    getElementById: (id) => (id === 'btn-chronicle-all' ? allBtn : (id === 'event-log' ? logEl : null)),
    querySelector: () => null,
    querySelectorAll: (sel) => (sel === '[data-chronicle-cat]' ? checkboxes : []),
    addEventListener() {},
    removeEventListener() {}
  };

  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/ui_tips.js'), 'utf8'), ctx, { filename: 'src/ui_tips.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/ui.js'), 'utf8'), ctx, { filename: 'src/ui.js' });

  world.chronicle = [];
  world.addLog('Murder in the alley!', 'crime');
  world.addLog('Skirmish broke out!', 'drama');
  world.addLog('Anya welcomed a child!', 'life');
  world.addLog('Autumn winds sweep the valley.', 'season');
  world.addLog('Bob built a wooden storage crate at (10,12).', 'build');
  world.addLog("Bram couldn't build wall at (8,8) — blocked", 'blockers');

  const chronicleFilters = { crime: true, drama: true, life: true, season: true, build: true, blockers: false };
  const App = {
    Sim,
    cfg: Sim.CONFIG,
    world,
    npcs: [],
    logEl,
    inspectorEl: makeStubEl('div'),
    rosterEl: makeStubEl('div'),
    rosterListEl: makeStubEl('div'),
    rosterCountEl: makeStubEl('span'),
    rosterSearchEl: makeStubEl('input'),
    rosterPinSummaryEl: makeStubEl('button'),
    statsEl: makeStubEl('div'),
    tileTooltipEl: makeStubEl('div'),
    activeTab: 'inspector',
    chronicleShowAll: false,
    PIN_PALETTE: ['#ef4444'],
    _suspectScratch: [],
    CHRONICLE_FILTER_KEY: 'sim_chronicle_filters',
    chronicleFilters,
    spawnDeathMarker() {},
    spawnChroniclePing() {},
    clearSelection() {}
  };

  const ui = Sim.initUI(App);
  ui.rebuildChronicleDOM();

  const visibleCats = () => logEl.children.map((el) => el.className.split(' ')[1]);
  assert.ok(visibleCats().includes('build'), 'Build entry must be visible by default');
  assert.ok(!visibleCats().includes('blockers'), 'Blockers entry must be hidden by default');
  assert.strictEqual(allBtn.classList.contains('is-active'), false, 'All button should not be active when Blockers is unchecked');

  // Uncheck Build -> hides Build while keeping Life visible
  const buildCb = checkboxes.find((c) => c.dataset.chronicleCat === 'build');
  buildCb.checked = false;
  buildCb.dispatch('change');
  assert.ok(!visibleCats().includes('build'), 'Unchecking Build must hide Build entries');
  assert.ok(visibleCats().includes('life'), 'Unchecking Build must keep Life entries visible');
  assert.strictEqual(chronicleFilters.build, false);

  // Click All while Build & Blockers are unchecked -> checks ALL 6
  allBtn.dispatch('click');
  for (const cb of checkboxes) {
    const k = cb.dataset.chronicleCat;
    assert.strictEqual(cb.checked, true, `All click must check ${k}`);
    assert.strictEqual(chronicleFilters[k], true, `All click must set chronicleFilters.${k}=true`);
    assert.strictEqual(cb.parentElement.classList.contains('is-off'), false, `${k} chip must not be .is-off`);
  }
  assert.strictEqual(allBtn.classList.contains('is-active'), true, 'All button must be active when all 6 checked');
  assert.strictEqual(visibleCats().length, 6, 'All 6 entries (incl. Build and Blockers) must be visible');

  // Click All again while ALL 6 are checked -> unchecks ALL 6 and clears feed
  allBtn.dispatch('click');
  for (const cb of checkboxes) {
    const k = cb.dataset.chronicleCat;
    assert.strictEqual(cb.checked, false, `Second All click must uncheck ${k}`);
    assert.strictEqual(chronicleFilters[k], false, `Second All click must set chronicleFilters.${k}=false`);
    assert.strictEqual(cb.parentElement.classList.contains('is-off'), true, `${k} chip must be .is-off`);
  }
  assert.strictEqual(allBtn.classList.contains('is-active'), false, 'All button must deactivate when all 6 unchecked');
  assert.strictEqual(visibleCats().length, 0, 'Unchecking all categories must clear visible Chronicle feed');

  // Click All from empty state -> checks ALL 6 again
  allBtn.dispatch('click');
  for (const cb of checkboxes) assert.strictEqual(cb.checked, true);
  assert.strictEqual(visibleCats().length, 6);
  console.log('[PASS] Check 3: Live Build toggle & All check-all / uncheck-all behavior');

  console.log('ALL CHRONICLE BUILD & ALL-TOGGLE CHECKS PASSED');
}

main();
