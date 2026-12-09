// Pure Just-In-Time Onboarding tips & toast utility.
// Zero formal tutorial wall — quiet one-time 1-line tips the very first time a mechanic matters.
import { G, saveLife } from '../state.js';
import { analytics } from '../analytics.js';

let toastTimer = 0;

export function clearToast() {
  clearTimeout(toastTimer);
  const el = document.getElementById('toast');
  if (el) el.hidden = true;
}

export function showToast(message, ms = 3200) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  // On Board screen, anchor cleanly inside the bottom edge of #boardWell so it NEVER overlaps
  // the NEXT bay, Mine Cart rail, Resource Strip, Leather Belt, or 3-Piece Tray on any viewport!
  if (G.screen === 'board') {
    const well = document.getElementById('boardWell');
    const r = well ? well.getBoundingClientRect() : null;
    if (r && r.height > 80) {
      el.style.top = 'auto';
      el.style.bottom = `${Math.max(12, Math.round(window.innerHeight - r.bottom + 10))}px`;
      el.style.left = `${Math.round(r.left + r.width / 2)}px`;
    }
  } else {
    el.style.top = '';
    el.style.bottom = '';
    el.style.left = '';
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

export function tipOnce(key, message, ms = 4800) {
  G.life.tips = G.life.tips || {};
  if (G.life.tips[key]) return false;
  G.life.tips[key] = true;
  saveLife();
  analytics.track('tip_shown', { tip: key });
  showToast(message, ms);
  return true;
}
