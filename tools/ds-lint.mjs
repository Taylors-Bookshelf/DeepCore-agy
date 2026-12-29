#!/usr/bin/env node
// Design-System & Anti-Drift Linter (`npm run lint:ds`)
// 1. Strict 1:1 token sync: design/tokens.json <-> src/styles/tokens.css
// 2. Drift ratchet on src/styles.css against tools/ds-baseline.json (zero new drift allowed!)
//    Run `UPDATE=1 node tools/ds-lint.mjs` to ratchet the baseline DOWN after cleanup passes.
// 3. Strict version & branding consistency across config.js, index.html, and sw.js.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const UPDATE = !!process.env.UPDATE;

const tokensJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'design', 'tokens.json'), 'utf8'));
const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const tokensCss = fs.readFileSync(path.join(ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
const stylesCss = fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const baselinePath = path.join(ROOT, 'tools', 'ds-baseline.json');

const camelToKebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

let errors = 0;
const fail = (msg) => { console.error(`  ✗ ${msg}`); errors++; };
const ok = (msg) => { console.log(`  ✓ ${msg}`); };

console.log('=== Deepcore Blocks Design-System Lint ===\n');

// ---- 1. Strict Token Sync (design/tokens.json <-> src/styles/tokens.css) ----
const cssVars = new Map();
for (const m of tokensCss.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
  cssVars.set(m[1], m[2].trim());
}

const expectedTokens = [];
for (const [k, v] of Object.entries(tokensJson.color || {})) {
  expectedTokens.push([`--${camelToKebab(k)}`, String(v)]);
}
for (const [k, v] of Object.entries(tokensJson.radius || {})) {
  expectedTokens.push([`--r-${camelToKebab(k)}`, String(v)]);
}
for (const [k, v] of Object.entries(tokensJson.space || {})) {
  expectedTokens.push([`--space-${camelToKebab(k)}`, String(v)]);
}
if (tokensJson.tap?.min) {
  expectedTokens.push(['--tap-min', String(tokensJson.tap.min)]);
}
for (const [k, v] of Object.entries(tokensJson.zIndex || {})) {
  expectedTokens.push([`--z-${camelToKebab(k)}`, String(v)]);
}

let missingOrMismatch = 0;
for (const [varName, expected] of expectedTokens) {
  const actual = cssVars.get(varName);
  if (!actual) {
    fail(`Missing token ${varName} in src/styles/tokens.css (expected ${expected})`);
    missingOrMismatch++;
  } else if (actual.toLowerCase() !== expected.toLowerCase()) {
    fail(`Token mismatch ${varName}: tokens.css has "${actual}", tokens.json has "${expected}"`);
    missingOrMismatch++;
  }
}
if (missingOrMismatch === 0) {
  ok(`All ${expectedTokens.length} tokens synced 1:1 between design/tokens.json and src/styles/tokens.css`);
}

// ---- Leftovers: imports nobody uses, and sprites nobody draws ----
const srcFiles = ['src', 'src/games', 'src/ui', 'src/ui/px'].flatMap((dir) => fs.readdirSync(path.join(ROOT, dir))
  .filter((f) => f.endsWith('.js')).map((f) => path.join(ROOT, dir, f)));
const srcText = new Map(srcFiles.map((f) => [f, fs.readFileSync(f, 'utf8')]));
let leftovers = 0;
for (const f of srcFiles) {
  const rel = path.relative(ROOT, f);
  if (!swJs.includes(`./${rel}`)) { fail(`${rel} is missing from the offline list in sw.js`); leftovers++; }
}
for (const [, name] of (stylesCss + indexHtml).matchAll(/var\((--[a-z0-9-]+)/g)) {
  if (!cssVars.has(name) && !stylesCss.includes(`${name}:`) && !['--s', '--v', '--hi', '--lo', '--u'].includes(name)) { fail(`${name} is used but never set`); leftovers++; }
}
for (const name of cssVars.keys()) {
  if (!(stylesCss + tokensCss).includes(`var(${name}`)) { fail(`Token ${name} is never used`); leftovers++; }
}
for (const [file, text] of srcText) {
  for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from/g)) {
    for (const name of m[1].split(',').map((x) => x.trim().split(' as ').pop()).filter(Boolean)) {
      if (text.match(new RegExp(`\\b${name}\\b`, 'g')).length < 2) { fail(`Unused import ${name} in ${path.relative(ROOT, file)}`); leftovers++; }
    }
  }
}
const drawnFrom = [...srcText].filter(([f]) => !f.endsWith('assets.js')).map(([, t]) => t).join('\n') + indexHtml;
const assetsJs = srcText.get(path.join(ROOT, 'src', 'assets.js'));
for (const [, key, file] of assetsJs.matchAll(/^  (\w+): '(assets\/[^']+)'/gm)) {
  const used = drawnFrom.includes(key) || (assetsJs.match(new RegExp(`'${key}'`, 'g')) || []).length > 0 || /^tool_/.test(key);
  if (!used) { fail(`Sprite ${key} is loaded but never drawn`); leftovers++; }
  if (!swJs.includes(`./${file}`)) { fail(`Sprite ${key} is missing from the offline list in sw.js`); leftovers++; }
}
for (const sheet of ['src/styles.css', 'src/styles/tokens.css']) {
  const css = fs.readFileSync(path.join(ROOT, sheet), 'utf8');
  for (const [, url] of css.matchAll(/url\(["']?([^"')]+)/g)) {
    if (url.startsWith('data:')) continue;
    const file = path.posix.normalize(path.posix.join(path.posix.dirname(sheet), url));
    if (!swJs.includes(`./${file}`) || !fs.existsSync(path.join(ROOT, file))) { fail(`${file}, used in ${sheet}, is missing or not in the offline list in sw.js`); leftovers++; }
  }
}
if (!leftovers) ok('No unused imports or undrawn sprites, and every picture and font is in the offline list');

// ---- 2. Drift Ratchet on src/styles.css ----
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const cleanCss = stripComments(stylesCss);

const rawHexColors = (cleanCss.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length;

let offScaleRadii = 0;
for (const m of cleanCss.matchAll(/border-radius\s*:\s*([^;}{]+);/gi)) {
  const val = m[1].trim();
  const parts = val.split(/\s+/);
  const bad = parts.some((p) => {
    if (p === '0' || p === '0px' || p === '50%') return false;
    if (/^var\(--r-[a-z0-9-]+\)$/.test(p)) return false;
    return true;
  });
  if (bad) offScaleRadii++;
}

let rawPxFontSizes = 0;
for (const m of cleanCss.matchAll(/font-size\s*:\s*([^;}{]+);/gi)) {
  const val = m[1].trim();
  if (/\d+(\.\d+)?px\b/i.test(val) && !val.includes('--ts')) {
    rawPxFontSizes++;
  }
}

let rawZIndexes = 0;
for (const m of cleanCss.matchAll(/z-index\s*:\s*([^;}{]+);/gi)) {
  const val = m[1].trim();
  if (/^-?\d+$/.test(val)) {
    rawZIndexes++;
  }
}

const current = { rawHexColors, offScaleRadii, rawPxFontSizes, rawZIndexes };

if (UPDATE || !fs.existsSync(baselinePath)) {
  fs.writeFileSync(baselinePath, JSON.stringify(current, null, 2) + '\n');
  ok(`Saved drift-ratchet baseline to tools/ds-baseline.json: ${JSON.stringify(current)}`);
} else {
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  let drifted = false;
  let improved = false;
  for (const [k, val] of Object.entries(current)) {
    const base = baseline[k] ?? Infinity;
    if (val > base) {
      fail(`CSS drift increased for ${k}: ${val} > baseline ${base} (use tokens in src/styles/tokens.css!)`);
      drifted = true;
    } else if (val < base) {
      improved = true;
    }
  }
  if (!drifted) {
    ok(`CSS drift ratchet passed: ${JSON.stringify(current)} (baseline: ${JSON.stringify(baseline)})`);
    if (improved) {
      console.log('    Tip: metrics improved! Run `UPDATE=1 node tools/ds-lint.mjs` to lock in the lower baseline.');
    }
  }
}

// ---- 3. Strict Version & Player-Facing Copy Consistency ----
const ver = CONFIG.displayVersion;
const swExpected = `deepcore-agy-v${ver.replace(/\./g, '-')}`;
let metaOk = true;
if (pkgJson.version !== ver) {
  fail(`package.json version "${pkgJson.version}" does not match CONFIG.displayVersion "${ver}"`);
  metaOk = false;
}
if (tokensJson.meta?.version !== ver) {
  fail(`design/tokens.json meta.version "${tokensJson.meta?.version}" does not match CONFIG.displayVersion "${ver}"`);
  metaOk = false;
}
if (!swJs.includes(`CACHE_NAME = '${swExpected}'`)) {
  fail(`sw.js CACHE_NAME does not match displayVersion ${ver} (expected "${swExpected}")`);
  metaOk = false;
}
if (!indexHtml.includes(`Deepcore Blocks v${ver}`)) {
  fail(`index.html version fallback does not match displayVersion "${ver}"`);
  metaOk = false;
}
if (!indexHtml.includes('src/styles/tokens.css')) {
  fail('index.html must load src/styles/tokens.css before src/styles.css');
  metaOk = false;
}
// Reject exposed "Deepcore-agy" inside player-facing footer/settings spans
const homeVerMatch = indexHtml.match(/id="homeVer"[^>]*>([^<]*)</);
const setVerMatch = indexHtml.match(/id="settingsVer"[^>]*>([^<]*)</);
for (const [label, match] of [['#homeVer', homeVerMatch], ['#settingsVer', setVerMatch]]) {
  if (!match) {
    fail(`Missing ${label} element in index.html`);
    metaOk = false;
  } else if (/deepcore-agy/i.test(match[1])) {
    fail(`${label} exposes internal "Deepcore-agy" codename: "${match[1]}"`);
    metaOk = false;
  }
}
if (metaOk) {
  ok(`Version metadata consistent (${ver}) & player-facing branding clean across config.js, index.html, and sw.js`);
}

console.log('');
if (errors > 0) {
  console.error(`Design-system lint FAILED (${errors} issue${errors === 1 ? '' : 's'}).`);
  process.exit(1);
}
console.log('Design-system lint PASSED.');
