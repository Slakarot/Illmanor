#!/usr/bin/env node
'use strict';

// v2.8.15 Verification Suite: First-Click Contextual UI Tips
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeMemStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map
  };
}

global.window = global;
global.performance = { now: () => 0 };
global.document = {
  readyState: 'complete',
  body: { classList: { contains: () => false } },
  getElementById: () => null,
  querySelector: () => null,
  addEventListener: () => {}
};
global.localStorage = makeMemStorage();

// 1. Parse check all src/*.js files (including src/ui_tips.js)
const allSrc = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort();
assert.ok(allSrc.includes('ui_tips.js'), 'src/ui_tips.js must exist');
for (let i = 0; i < allSrc.length; i++) {
  const f = allSrc[i];
  new vm.Script(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), { filename: f });
}
console.log(`[PASS] 1. vm.Script syntax OK (${allSrc.length}/${allSrc.length} src/*.js, incl. ui_tips.js)`);

// Load config/npc/ui_tips minimally to verify version & tip API
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'src/config.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'src/meta.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'src/logger.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'src/traits.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'src/appearances.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'src/npc.js'), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'src/ui_tips.js'), 'utf8'));

const Sim = global.Sim;
const Tips = Sim.UITips;

// 2. Version bump, index.html tags & markup checks
assert.strictEqual(Sim.BUILD_VERSION, 'v2.8.15', 'BUILD_VERSION must be v2.8.15');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.ok(indexHtml.includes('<title>Illmanor — v2.8.15</title>'), 'index.html title must be v2.8.15');
const v304Matches = indexHtml.match(/\?v=304/g) || [];
assert.strictEqual(v304Matches.length, 26, `Expected 26x ?v=304 in index.html, got ${v304Matches.length}`);
assert.ok(indexHtml.includes('id="ui-tip-popover"'), 'index.html must include #ui-tip-popover');
assert.ok(indexHtml.includes('id="btn-ui-tip-got-it"'), 'index.html must include Got it button');
assert.ok(indexHtml.includes('id="btn-ui-tip-disable"'), 'index.html must include Disable all tips button');
assert.ok(indexHtml.includes('id="menu-tips-enabled"') && indexHtml.includes('id="btn-menu-reset-tips"'), 'Menu Settings must include tips toggle & reset');
assert.ok(indexHtml.includes('id="help-tips-enabled"') && indexHtml.includes('id="btn-help-reset-tips"'), 'Help Popover must include tips toggle & reset');
assert.ok(indexHtml.indexOf('src/ui_tips.js?v=304') < indexHtml.indexOf('src/ui.js?v=304'), 'ui_tips.js must load before ui.js');
console.log('[PASS] 2. Version v2.8.15, 26x ?v=304 & popover/settings markup verified');

// 3. Complete 11-tip roster verification
const EXPECTED_IDS = [
  'zone_estates', 'zone_plaza', 'zone_craft', 'zone_municipal', 'zone_commons',
  'dvr_clapperboard', 'placeables_panel',
  'inspector_villager', 'inspector_estate',
  'speed_controls', 'audio_controls'
];
for (let i = 0; i < EXPECTED_IDS.length; i++) {
  const id = EXPECTED_IDS[i];
  const entry = Tips.TIPS[id];
  assert.ok(entry, `Missing tip ID: ${id}`);
  assert.ok(typeof entry.title === 'string' && entry.title.trim().length > 0, `Empty title for ${id}`);
  assert.ok(typeof entry.body === 'string' && entry.body.trim().length > 10, `Empty body for ${id}`);
}
console.log(`[PASS] 3. All ${EXPECTED_IDS.length} required UI tip IDs present with non-empty titles & bodies`);

// 4. Persistence lifecycle: show -> markSeen -> suppress -> disableAll -> resetTips + safe storage errors
{
  const mem = makeMemStorage();
  Tips._setStorage(mem);
  assert.strictEqual(Tips.isEnabled(), true, 'Tips default to enabled');
  assert.strictEqual(Tips.show('zone_estates'), true, 'First show of zone_estates should display');
  assert.strictEqual(Tips.getActiveTipId(), 'zone_estates', 'Active tip should be zone_estates');
  assert.strictEqual(Tips.dismissCurrent(), true, 'Got it should mark active tip seen');
  assert.strictEqual(Tips.hasSeen('zone_estates'), true, 'zone_estates should be marked seen');
  assert.strictEqual(Tips.isOpen(), false, 'Popover should close after dismiss');
  assert.strictEqual(Tips.show('zone_estates'), false, 'Seen tip must not re-trigger');

  // Verify JSON persisted in localStorage
  const savedArr = JSON.parse(mem.getItem('illmanor_seen_tips'));
  assert.deepStrictEqual(savedArr, ['zone_estates'], 'illmanor_seen_tips must persist dismissed IDs');

  // Disable all tips
  assert.strictEqual(Tips.disableAll(), false, 'disableAll returns false (disabled)');
  assert.strictEqual(mem.getItem('illmanor_tips_enabled'), 'false', 'illmanor_tips_enabled must persist false');
  assert.strictEqual(Tips.show('zone_plaza'), false, 'Disabled tips must suppress unseen tips');

  // Reload from same storage -> still disabled & still seen
  Tips._setStorage(mem);
  assert.strictEqual(Tips.isEnabled(), false, 'Reload preserves disabled state');
  assert.strictEqual(Tips.hasSeen('zone_estates'), true, 'Reload preserves seen set');

  // Reset tips restores everything
  Tips.resetTips();
  assert.strictEqual(Tips.isEnabled(), true, 'resetTips re-enables tips');
  assert.strictEqual(Tips.hasSeen('zone_estates'), false, 'resetTips clears seen tips');
  assert.strictEqual(Tips.show('zone_estates'), true, 'Previously seen tip shows again after resetTips');

  // Throwing storage (private/incognito simulation) must never throw
  const broken = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); },
    removeItem() { throw new Error('blocked'); }
  };
  Tips._setStorage(broken);
  assert.strictEqual(Tips.isEnabled(), true, 'Broken storage falls back safely to enabled');
  assert.strictEqual(Tips.show('speed_controls'), true, 'show() works with broken storage');
  assert.strictEqual(Tips.markSeen('speed_controls'), true, 'markSeen() does not throw with broken storage');
  console.log('[PASS] 4. Persistence lifecycle (show/seen/disableAll/resetTips/incognito-safe) verified');
}

// 5. Viewport clamping check (1280x720 and 1920x1080 edge anchors)
{
  const pTopRight = Tips._computeClampedPos({ left: 1260, top: 8, right: 1278, bottom: 32 }, 280, 120, 1280, 720);
  assert.ok(pTopRight.left >= 12 && pTopRight.left + 280 <= 1280 - 12, `Top-right clamped left out of bounds: ${pTopRight.left}`);
  assert.ok(pTopRight.top >= 12 && pTopRight.top + 120 <= 720 - 12, `Top-right clamped top out of bounds: ${pTopRight.top}`);

  const pBottomLeft = Tips._computeClampedPos({ left: 4, top: 690, right: 90, bottom: 716 }, 280, 120, 1280, 720);
  assert.ok(pBottomLeft.left >= 12 && pBottomLeft.left + 280 <= 1280 - 12, `Bottom-left clamped left out of bounds: ${pBottomLeft.left}`);
  assert.ok(pBottomLeft.top >= 12 && pBottomLeft.top + 120 <= 720 - 12, `Bottom-left clamped top out of bounds: ${pBottomLeft.top}`);
  assert.ok(pBottomLeft.top < 690, 'Bottom trigger should flip popover above button');

  const p1080 = Tips._computeClampedPos({ left: 1890, top: 10, right: 1916, bottom: 38 }, 280, 120, 1920, 1080);
  assert.ok(p1080.left >= 12 && p1080.left + 280 <= 1920 - 12, `1080p edge clamped left out of bounds: ${p1080.left}`);
  console.log('[PASS] 5. Viewport clamping (12px margin & bottom flip) verified at 1280x720 and 1920x1080');
}

console.log('\nALL v2.8.15 FIRST-CLICK CONTEXTUAL UI TIPS TESTS PASSED (5/5)');
