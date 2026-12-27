// Buttons, cards, signs and belt loops are painted, not styled: anything matching a rule below gets a canvas
// of its own size in art pixels, repainted when its size or state changes.
import { Px } from './engine.js';
import * as P from './parts.js';
import { unitOf } from './view.js';

const off = (el) => el.disabled || el.getAttribute('aria-disabled') === 'true';
const on = (el) => el.classList.contains('active') || el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-checked') === 'true';

// Pressed in and underlined in gold: the tab or choice you are on
function chosen(p, w, h) {
  P.button(p, 0, 0, w, h, 'timber', { down: true });
  for (let q = 2; q < w - 2; q++) { p.col(q, h - 4, '#ffd460'); p.col(q, h - 3, '#ffd460'); }
}
const RULES = [
  ['.craft-tab, .tab-btn, .seg-btn', (el) => (on(el) ? 'chosen' : 'timber')],
  ['.px-btn-gold', (el) => (off(el) ? 'spent' : 'brass')],
  ['.px-btn', (el) => (el.classList.contains('btn-danger') ? 'red' : off(el) && !el.classList.contains('is-short') ? 'spent' : 'timber')],
  ['.top-icon-btn', (el) => (off(el) ? 'spent' : 'timber')],
  ['.slot-rotate .sr-box', (el) => (el.parentElement.classList.contains('ready') ? 'brass' : 'iron')],
  ['.loop', (el) => (el.dataset.loop + (el.classList.contains('hot') ? '!' : ''))],
  ['[data-skin]', (el) => el.dataset.skin + (el.classList.contains('hot') ? '!' : '')],
];
const ALL = RULES.map((r) => r[0]).join(', ');

const PAINT = {
  timber: (p, w, h) => P.button(p, 0, 0, w, h, 'timber'),
  brass: (p, w, h) => P.button(p, 0, 0, w, h, 'brass'),
  spent: (p, w, h) => P.button(p, 0, 0, w, h, 'spent'),
  red: (p, w, h) => P.button(p, 0, 0, w, h, 'red'),
  iron: (p, w, h) => P.button(p, 0, 0, w, h, 'iron'),
  chosen,
  loaded: (p, w, h) => P.pocket(p, 0, 0, w, h),
  'loaded!': (p, w, h) => P.pocket(p, 0, 0, w, h, { rim: 2, hot: true }),
  empty: (p, w, h) => P.hollow(p, 0, 0, w, h),
  'empty!': (p, w, h) => P.hollow(p, 0, 0, w, h, { hot: true }),
  sewn: (p, w, h) => { P.sewn(p, 0, 0, w, h); p.light(w / 2, h / 2, 30, 0.7, 60); },
  'sewn!': (p, w, h) => { P.sewn(p, 0, 0, w, h, { hot: true }); p.light(w / 2, h / 2, 30, 0.8, 60); },
  panel: (p, w, h) => P.panel(p, 1, 1, w - 2, h - 2),
  sign: (p, w, h) => { P.sign(p, 0, 1, w, h - 2, { rows: h > 40 ? 3 : h > 24 ? 2 : 1, straps: false, drop: false }); for (const [a, b] of [[4, 4], [w - 7, 4], [4, h - 7], [w - 7, h - 7]]) p.rivet(a, b); p.light(w / 2, h / 2, 60, 0.72, Math.max(120, w)); },
  strapped: (p, w, h) => { P.sign(p, 0, 1, w, h - 2, { rows: h > 24 ? 2 : 1, drop: false }); p.light(w / 2, h / 2, 60, 0.72, Math.max(120, w)); },
  well: (p, w, h) => { p.recess(0, 0, w, h, { k: 0.4 }); p.light(w / 2, h / 2, 40, 0.5, Math.max(80, w)); },
  open: (p, w, h) => P.tint(p, 0, 0, w, h),
  rule: (p, w) => P.rule(p, 0, 0, w),
  up: (p, w) => { P.notch(p, w >> 1, 0, true); p.light(w / 2, 0, 20, 0.8, 40); },
  down: (p, w) => { P.notch(p, w >> 1, 0, false); p.light(w / 2, 0, 20, 0.8, 40); },
  chains: (p, w, h) => { p.chain(22, 0, h); p.chain(w - 23, 0, h); p.light(w / 2, h, 60, 0.5, 220); },
  off: (p) => { P.lever(p, 0, 0, false); p.light(23, 10, 26, 0.7, 60); },
  on: (p) => { P.lever(p, 0, 0, true); p.light(23, 10, 26, 0.7, 60); },
};

const cache = new Map();
function painted(kind, w, h) {
  const id = `${kind}/${w}/${h}`;
  let cv = cache.get(id);
  if (!cv) {
    const p = new Px(w, h, { clear: true });
    PAINT[kind](p, w, h);
    cv = p.render();
    if (cache.size > 240) cache.delete(cache.keys().next().value);
    cache.set(id, cv);
  }
  return cv;
}

function dress(el, size) {
  const rule = RULES.find(([s]) => el.matches(s));
  if (!rule) return;
  const kind = rule[1](el);
  if (!PAINT[kind]) return;
  if (size) el.__box = size;
  const [bw, bh] = el.__box || [el.offsetWidth, el.offsetHeight];
  if (!bw || !bh) return;
  const u = unitOf(el), w = Math.max(4, Math.round(bw / u)), h = Math.max(1, Math.round(bh / u)), id = `${kind}/${w}/${h}/${u}`;
  let cv = el.querySelector(':scope > canvas.skin');
  if (cv && cv.dataset.id === id) return;
  if (!cv) {
    cv = document.createElement('canvas');
    cv.className = 'skin';
    cv.setAttribute('aria-hidden', 'true');
    el.prepend(cv);
  }
  cv.dataset.id = id;
  cv.width = w; cv.height = h;
  cv.style.width = `${w * u}px`; cv.style.height = `${h * u}px`;
  cv.getContext('2d').drawImage(painted(kind, w, h), 0, 0);
}

let sizes = null;
function meet(root) {
  if (root.nodeType !== 1) return;
  if (root.matches(ALL)) { sizes.observe(root); dress(root); }
  root.querySelectorAll(ALL).forEach((el) => { sizes.observe(el); dress(el); });
}

export function installSkins() {
  sizes = new ResizeObserver((list) => list.forEach((e) => {
    const b = e.borderBoxSize?.[0];
    dress(e.target, b ? [b.inlineSize, b.blockSize] : [e.target.offsetWidth, e.target.offsetHeight]);
  }));
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'childList') {
        m.addedNodes.forEach(meet);
        if (m.removedNodes.length && m.target.matches?.(ALL)) dress(m.target);
      } else if (m.target.matches(ALL)) dress(m.target);
      else if (m.attributeName === 'class') m.target.querySelectorAll?.('.sr-box').forEach((el) => dress(el));
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'disabled', 'aria-disabled', 'aria-selected', 'aria-checked', 'data-skin', 'data-loop'] });
  meet(document.body);
}
// Levers follow their hidden checkbox
export function syncLevers() {
  document.querySelectorAll('.toggle-row input').forEach((q) => { q.parentElement.querySelector('.lever').dataset.skin = q.checked ? 'on' : 'off'; });
}
// After the art pixel changes size
export function redress() { document.querySelectorAll(ALL).forEach((el) => { el.__box = null; dress(el); }); }
