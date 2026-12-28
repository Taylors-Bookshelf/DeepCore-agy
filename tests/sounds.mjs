#!/usr/bin/env node
// Sound check (`npm run test:sounds`): plays every effect through the game's own audio code, offline, and
// compares its peak and loudness with tests/sounds.json. The sounds that came from the first DeepCore are held
// to the levels of its own recordings, so they can't get quieter, louder or lost again without a test failing.
//   UPDATE=1 node tests/sounds.mjs           records the levels of new sounds (never the original ones)
//   OUT=/some/folder node tests/sounds.mjs   also saves each sound as a .wav to listen to
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../tools/serve.mjs';
import { launchBrowser } from './browser.mjs';

const FILE = fileURLToPath(new URL('./sounds.json', import.meta.url));
const { UPDATE, OUT } = process.env;
const SR = 48000;
const SLOT = 6;

// [name, sound, arguments]. The first block keeps the order of the original recordings: the order sets each sound's random seed.
const PLAN = [
  ['place', 'place'], ['praise', 'praise'], ['gem', 'gem'],
  ['combo-2', 'combo', 2], ['combo-3', 'combo', 3], ['combo-4', 'combo', 4],
  ['callout-3', 'callout', 3], ['callout-5', 'callout', 5], ['callout-8', 'callout', 8], ['callout-12', 'callout', 12],
  ['dim', 'dim'], ['lost', 'lost'], ['allClear', 'allClear'], ['find', 'find'], ['drill', 'drill'], ['blastBoom', 'blastBoom'],
  ['sledge', 'sledge'], ['potion', 'potion'], ['wore', 'wore'], ['saved', 'saved'], ['mined', 'mined'], ['noStar', 'noStar'],
  ['caveIn', 'caveIn'], ['craft', 'craft'], ['forge', 'forge'], ['build', 'build'], ['belt', 'belt'], ['notice', 'notice'],
  ['coal-0', 'coal', 0], ['coal-3', 'coal', 3], ['coal-6', 'coal', 6], ['hint', 'hint'], ['nudge', 'nudge'], ['vol', 'vol'],
  ['core', 'core'], ['portal', 'portal'], ['line-1', null], ['line-2', 'clear', 1, 0], ['line-3', 'clear', 2, 0], ['line-streak4', 'clear', 1, 4],
  // Made for this version
  ['fuse', 'fuse'], ['blast', 'blast'], ['crack-1', 'crack', 0.08, 1], ['crack-3', 'crack', 0.08, 3], ['crack-5', 'crack', 0.08, 5],
  ['prism', 'prism'], ['extract', 'extract'], ['drillRun', 'drillRun', 0.3, 0.06], ['swing', 'swing'], ['rotate', 'rotate'], ['prismKey', 'prismKey'],
  ['cartRoll', 'cartRoll'], ['starGain', 'starGain', 1], ['chestOpen', 'chestOpen'],
  ['chestLand', 'chestLand'],
  ['puffOpen', 'puffOpen'], ['puffGrab', 'puffGrab'], ['chip-1', 'chip', 1], ['chip-3', 'chip', 3],
];

let httpUrl = 'http://localhost:8080', server = null;
try { const s = await createServer(0, '127.0.0.1'); server = s.server; httpUrl = s.url; } catch {}
const { browser, baseUrl } = await launchBrowser(httpUrl);
const page = await (await browser.newContext({ viewport: { width: 400, height: 400 } })).newPage();
await page.goto(`${baseUrl}/LICENSE`);

const got = await page.evaluate(async ({ PLAN, SR, SLOT }) => {
  let s = 1;
  Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // The game gets an offline audio context that always says "running", with a clock moved to each sound's slot
  const off = new OfflineAudioContext(1, SR * SLOT * PLAN.length, SR);
  let T = 1e6;
  const fake = new Proxy(off, { get(t, k) {
    if (k === 'state') return 'running';
    if (k === 'currentTime') return T;
    if (k === 'resume' || k === 'suspend' || k === 'close') return () => Promise.resolve();
    const v = t[k];
    return typeof v === 'function' ? v.bind(t) : v;
  } });
  window.AudioContext = window.webkitAudioContext = function () { return fake; };
  const { SND, blip, configureAudio } = await import('/src/audio.js');
  configureAudio({ sfxOn: true, musicOn: false, sfxVol: 70 });
  blip(440, 0.01, 'sine', 0); // builds the volume controls before the tape runs
  PLAN.forEach(([, k, ...a], i) => off.suspend(i * SLOT).then(() => {
    T = i * SLOT; s = 1000 + i;
    if (k) SND[k]?.(...a);
    T = 1e6;
    off.resume();
  }));
  const d = (await off.startRendering()).getChannelData(0);
  return PLAN.map(([name, k], i) => {
    const x = d.subarray(i * SLOT * SR, (i + 1) * SLOT * SR);
    let peak = 0, sum = 0, end = 0;
    x.forEach((v, j) => { peak = Math.max(peak, Math.abs(v)); sum += v * v; if (Math.abs(v) > 1e-4) end = j; });
    let b = '';
    const pcm = new Uint8Array(Int16Array.from(x.subarray(0, end + SR / 20), (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)))).buffer);
    for (let j = 0; j < pcm.length; j += 32768) b += String.fromCharCode(...pcm.subarray(j, j + 32768));
    return { name, missing: !!k && !SND[k], peak, loud: 10 * Math.log10(sum / SR + 1e-9), pcm: btoa(b) };
  });
}, { PLAN, SR, SLOT });
await browser.close();
server?.close();

if (OUT) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const g of got) {
    const pcm = Buffer.from(g.pcm, 'base64'), h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    fs.writeFileSync(path.join(OUT, `${g.name}.wav`), Buffer.concat([h, pcm]));
  }
}

const want = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { original: {}, added: {} };
let bad = 0;
for (const g of got) {
  if (g.name === 'line-1') continue;
  const ref = want.original[g.name] || (!UPDATE && want.added[g.name]);
  if (!ref) {
    if (UPDATE && !g.missing) { want.added[g.name] = [Number(g.peak.toFixed(3)), Number(g.loud.toFixed(1))]; continue; }
    console.error(`  ✗ ${g.name}: ${g.missing ? 'the game has no such sound' : 'no recorded level yet (UPDATE=1 records it)'}`); bad++; continue;
  }
  const dPeak = 20 * Math.log10((g.peak + 1e-6) / (ref[0] + 1e-6)), dLoud = g.loud - ref[1];
  if (g.missing || Math.abs(dPeak) > 1 || Math.abs(dLoud) > 1) {
    console.error(`  ✗ ${g.name}: ${g.missing ? 'gone' : `${dLoud.toFixed(1)} dB in loudness and ${dPeak.toFixed(1)} dB at its peak against its recording`}`); bad++;
  }
}
if (UPDATE) fs.writeFileSync(FILE, `${JSON.stringify(want, null, 1).replace(/\[\s+([-\d.]+),\s+([-\d.]+)\s+\]/g, '[$1, $2]')}\n`);
console.log(bad ? `\n${bad} sounds are off` : `  ✓ all ${got.length - 1} sounds match their recorded levels${UPDATE ? ' (new ones recorded)' : ''}`);
process.exit(bad ? 1 : 0);
