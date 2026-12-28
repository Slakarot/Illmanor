'use strict';

// Shared headless simulation loader for Illmanor test suites.
// Reads <script src="src/..."> load order directly from index.html so module
// splits automatically propagate to every migrated test without manual edits.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const INDEX_HTML_PATH = path.join(ROOT, 'index.html');
const HEADLESS_EXCLUDE_RE = /^src\/(meta|audio|renderer.*|ui.*|main)\.js$/;

function getScriptOrder(options = {}) {
  const html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const re = /<script\s+[^>]*src="(src\/[^"?]+)(?:\?[^"]*)?"[^>]*><\/script>/gi;
  const scripts = [];
  let m;
  while ((m = re.exec(html)) !== null) {
    scripts.push(m[1]);
  }
  const excludes = [];
  if (options.headless) excludes.push(HEADLESS_EXCLUDE_RE);
  if (Array.isArray(options.exclude)) {
    for (let i = 0; i < options.exclude.length; i++) excludes.push(options.exclude[i]);
  }
  if (excludes.length === 0) return scripts;
  return scripts.filter((rel) => {
    for (let i = 0; i < excludes.length; i++) {
      const rule = excludes[i];
      if (typeof rule === 'string' && rel === rule) return false;
      if (rule instanceof RegExp && rule.test(rel)) return false;
    }
    return true;
  });
}

function verifyAllScriptsParse() {
  const srcDir = path.join(ROOT, 'src');
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js')).sort();
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const code = fs.readFileSync(path.join(srcDir, f), 'utf8');
    new vm.Script(code, { filename: path.join('src', f) });
  }
  return files;
}

function makeDefaultMockCtx() {
  return {
    imageSmoothingEnabled: true,
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    font: '10px monospace',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, clearRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {},
    measureText(s) { return { width: String(s || '').length * 6 }; },
    fillText() {}, drawImage() {}, fillRect() {}, strokeRect() {}
  };
}

function loadIntoGlobal(options = {}) {
  if (!global.window) global.window = global;
  if (!global.performance) global.performance = { now: () => 0 };
  if (!global.document) {
    global.document = {
      getElementById: () => null,
      createElement: () => ({ width: 0, height: 0, getContext: () => null })
    };
  }
  if (!global.localStorage) {
    global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  }
  if (!global.btoa) global.btoa = (str) => Buffer.from(str, 'binary').toString('base64');
  if (!global.atob) global.atob = (str) => Buffer.from(str, 'base64').toString('binary');

  const scripts = getScriptOrder(options);
  for (let i = 0; i < scripts.length; i++) {
    const rel = scripts[i];
    const full = path.join(ROOT, rel);
    const code = fs.readFileSync(full, 'utf8');
    if (options.parseCheck) new vm.Script(code, { filename: rel });
    vm.runInThisContext(code, { filename: full });
  }
  return { Sim: global.Sim, scripts };
}

function createMulberry32(seed) {
  let s = (seed >>> 0);
  return function seededRandom() {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createSimContext(seed = 101, options = {}) {
  const seededRandom = createMulberry32(seed);
  const seededMath = Object.create(Math);
  seededMath.random = seededRandom;

  const ctx = {
    console, Math: seededMath, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
    Map, Set, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array,
    Float32Array, Float64Array,
    btoa: (str) => Buffer.from(str, 'binary').toString('base64'),
    atob: (str) => Buffer.from(str, 'base64').toString('binary'),
    performance: { now: () => 1000 },
    setTimeout: () => 0,
    clearTimeout: () => {},
    requestAnimationFrame: () => 0
  };
  if (options.document) ctx.document = options.document;
  if (options.localStorage) ctx.localStorage = options.localStorage;
  if (options.extraGlobals && typeof options.extraGlobals === 'object') {
    Object.assign(ctx, options.extraGlobals);
  }
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);

  const scripts = getScriptOrder(options);
  for (let i = 0; i < scripts.length; i++) {
    const rel = scripts[i];
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    if (options.parseCheck !== false) new vm.Script(code, { filename: rel });
    vm.runInContext(code, ctx, { filename: rel });
  }
  return { ctx, Sim: ctx.Sim, scripts, seededRandom };
}

module.exports = {
  ROOT,
  INDEX_HTML_PATH,
  HEADLESS_EXCLUDE_RE,
  getScriptOrder,
  verifyAllScriptsParse,
  makeDefaultMockCtx,
  loadIntoGlobal,
  createSimContext,
  createMulberry32
};
