// Fossil finds: every skeleton there is, the pieces you have pressed into place, and a page about each one you finish.
import { FOSSILS, fossilById } from '../fossils.js';
import { G, claimFossil, fossilParts, fossilReward, fossilWhole } from '../state.js';
import { analytics } from '../analytics.js';
import { SLAB_H, SLAB_W, paintSlab } from './px/fossils.js';
import { clearToast } from './onboarding.js';
import { pic } from './render.js';

const slab = (f, label) => `<canvas class="px" width="${SLAB_W}" height="${SLAB_H}" data-fossil="${f.id}" role="img" aria-label="${label}"></canvas>`;

export function createFossilController(nav) {
  const el = (id) => document.getElementById(id), dlg = el('fossilDialog'), body = el('fossilBody');
  let shown = '', scrolled = 0;

  const paint = () => body.querySelectorAll('[data-fossil]').forEach((cv) => paintSlab(cv, cv.dataset.fossil, fossilParts(cv.dataset.fossil)));

  // Finished ones with a reward waiting first, then the rest in their own order
  function list() {
    shown = '';
    el('fossilTitle').textContent = 'Fossil finds';
    el('fossilBackBtn').hidden = true;
    const whole = FOSSILS.filter((f) => fossilWhole(f.id)).length;
    body.innerHTML = `<p class="modal-note">${whole ? `${whole} of ${FOSSILS.length} skeletons finished.` : 'Chisel fossils out of the rock to find the pieces.'} Finish one for a reward.</p>`
      + [...FOSSILS].sort((a, b) => fossilReward(b.id) - fossilReward(a.id)).map((f) => {
        const n = fossilParts(f.id).filter(Boolean).length, all = f.parts.length, gift = fossilReward(f.id);
        const says = gift ? 'Tap for your reward' : n === all ? 'Finished' : `${n} of ${all}`;
        return `<button type="button" class="slab${n ? '' : ' unfound'}${gift ? ' gift' : ''}" data-open="${f.id}"${n ? '' : ' disabled'}>${slab(f, n ? `${f.name}, ${n} of ${all} pieces` : 'A skeleton you have not found yet')}`
          + `<span class="slab-cap"><b>${n ? f.name : '???'}</b><span>${gift ? pic('icon_treasure', 20) : ''}${says}</span></span></button>`;
      }).join('');
    paint();
    body.scrollTop = scrolled;
  }

  function page(id) {
    const f = fossilById(id), have = fossilParts(id), whole = fossilWhole(id);
    shown = id;
    el('fossilTitle').textContent = f.name;
    el('fossilBackBtn').hidden = false;
    body.innerHTML = slab(f, `${f.name}, ${have.filter(Boolean).length} of ${f.parts.length} pieces`).replace('class="px"', 'class="px slab-big"')
      + (whole
        ? `<p class="fossil-say"><b>${f.say}</b><span>${f.means}</span></p>
          <dl class="fossil-facts">${f.facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
          <p>${f.note}</p><p class="fossil-from">Facts from: ${f.from}</p>`
        : `<ul class="fossil-parts">${f.parts.map((p, k) => `<li class="${have[k] ? 'got' : ''}"><span>${p}</span><b>${have[k] ? 'Found' : 'Missing'}</b></li>`).join('')}</ul>
          <p class="modal-note">Find every piece to read about this animal and open a reward.</p>`);
    paint();
    body.scrollTop = 0;
    analytics.track('fossil_page', { id, whole });
  }

  function open(id = '') {
    clearToast();
    scrolled = 0;
    if (id) page(id); else list();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.sheet-card').focus({ preventScroll: true });
  }

  body.addEventListener('click', async (e) => {
    const id = e.target.closest('[data-open]')?.dataset.open;
    if (!id) return;
    scrolled = body.scrollTop;
    const reward = claimFossil(id);
    if (reward) await nav.openChest(`${fossilById(id).name}!`, reward);
    page(id);
  });
  el('fossilBackBtn').addEventListener('click', list);
  el('fossilCloseBtn').addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => { if (G.screen === 'home') nav.refreshHome(); });
  return { open, shown: () => shown };
}
