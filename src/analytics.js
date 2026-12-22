// Clean anonymous play analytics.
// Tags every event with edition: 'agy', honors Do Not Track / GPC + Settings opt-out,
// and NEVER sends network requests on localhost, 127.0.0.1, file:, or automated browser tests.
import { CONFIG } from './config.js';

const K_AID = 'deepcore-agy-aid';
const K_OPT = 'deepcore-agy-analytics';
const K_FIRST = 'deepcore-agy-first';
const K_SESS = 'deepcore-agy-sessions';
const K_QUEUE = 'deepcore-agy-unsent';
const MAX_UNSENT = 300;
const BATCH_MAX = 40; // stays under the 64 KB browsers allow for sends that outlive the page
const SESSION_GAP = 30 * 60 * 1000;

const getLS = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const setLS = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const uuid = () => (globalThis.crypto?.randomUUID
  ? globalThis.crypto.randomUUID()
  : 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36));

function isLocalOrAutomated() {
  if (typeof location === 'undefined') return true;
  const host = location.hostname || '';
  if (location.protocol === 'file:') return true;
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local')) return true;
  if (typeof navigator !== 'undefined' && navigator.webdriver) return true;
  return false;
}

const dnt = typeof navigator !== 'undefined' && (navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true);

export function pacificDay(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d);
}

const state = {
  queue: [],
  buffer: [],
  sid: null,
  sessionStart: 0,
  active: 0,
  visibleSince: 0,
  hiddenAt: 0,
  screen: 'home',
  board: null,
  timer: 0,
};

let aid = getLS(K_AID);
if (!aid) {
  aid = uuid();
  setLS(K_AID, aid);
}

const canSendNetwork = () => !isLocalOrAutomated() && !!CONFIG.posthogKey && !dnt && getLS(K_OPT) !== 'off';
const isUserEnabled = () => !!CONFIG.posthogKey && !dnt && getLS(K_OPT) !== 'off';
const activeMs = () => state.active + (state.visibleSince ? performance.now() - state.visibleSince : 0);

export function track(event, props = {}) {
  const now = new Date();
  const ev = {
    event,
    distinct_id: aid,
    timestamp: now.toISOString(),
    properties: {
      $process_person_profile: false,
      edition: CONFIG.edition,
      app_version: CONFIG.appVersion,
      sid: state.sid,
      screen: state.screen,
      board: state.board,
      session_ms: Math.round(performance.now() - state.sessionStart),
      session_active_ms: Math.round(activeMs()),
      ...props,
    },
  };
  state.buffer.push(ev);
  if (state.buffer.length > 500) state.buffer.shift();
  if (!canSendNetwork()) return;
  state.queue.push(ev);
  if (state.queue.length >= 20) flush(false);
  else if (!state.timer) state.timer = setTimeout(() => flush(false), 8000);
}

function keepUnsent() {
  state.queue = state.queue.slice(-MAX_UNSENT);
  setLS(K_QUEUE, JSON.stringify(state.queue));
}
function dropUnsent() {
  try { localStorage.removeItem(K_QUEUE); } catch {}
}

export function flush(unloading = false) {
  clearTimeout(state.timer);
  state.timer = 0;
  if (!state.queue.length || !canSendNetwork()) {
    state.queue = [];
    return;
  }
  // Offline play is normal here, so hold events until there is a connection.
  if (navigator.onLine === false) { keepUnsent(); return; }
  const waiting = state.queue;
  state.queue = [];
  dropUnsent();
  for (let i = 0; i < waiting.length; i += BATCH_MAX) sendBatch(waiting.slice(i, i + BATCH_MAX), unloading);
}

function sendBatch(batch, unloading) {
  const body = JSON.stringify({ api_key: CONFIG.posthogKey, batch });
  const url = (CONFIG.posthogHost || 'https://us.i.posthog.com').replace(/\/$/, '') + '/batch/';
  try {
    if (unloading && navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }))) return;
    fetch(url, { method: 'POST', body, keepalive: unloading, headers: { 'content-type': 'text/plain' } })
      .catch(() => { state.queue = batch.concat(state.queue); keepUnsent(); });
  } catch {}
}

function startSession(reason) {
  state.sid = uuid();
  state.sessionStart = performance.now();
  state.active = 0;
  state.visibleSince = performance.now();
  const today = pacificDay();
  const first = getLS(K_FIRST);
  if (!first) setLS(K_FIRST, today);
  let log = {};
  try { log = JSON.parse(getLS(K_SESS) || '{}'); } catch {}
  log[today] = (log[today] || 0) + 1;
  Object.keys(log).sort().slice(0, -14).forEach((k) => delete log[k]);
  setLS(K_SESS, JSON.stringify(log));
  const now = new Date();
  track('session_start', {
    reason,
    first_ever: !first,
    first_seen_day: first || today,
    sessions_today: log[today],
    local_hour: now.getHours(),
    local_dow: now.getDay(),
    pacific_day: today,
    vw: typeof innerWidth !== 'undefined' ? innerWidth : 0,
    vh: typeof innerHeight !== 'undefined' ? innerHeight : 0,
    dpr: typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1,
    installed: typeof matchMedia === 'function' && (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true),
    touch: typeof navigator !== 'undefined' ? navigator.maxTouchPoints > 0 : false,
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      state.active += performance.now() - state.visibleSince;
      state.visibleSince = 0;
      state.hiddenAt = Date.now();
      track('app_background');
      flush(true);
    } else {
      const away = Date.now() - state.hiddenAt;
      state.visibleSince = performance.now();
      if (state.hiddenAt && away > SESSION_GAP) startSession('resumed_after_gap');
      else track('app_foreground', { away_ms: away });
    }
  });
  addEventListener('pagehide', () => flush(true));
  addEventListener('error', (e) => track('js_error', {
    message: String(e.message || '').slice(0, 200),
    src: String(e.filename || '').split('/').pop(),
    line: e.lineno || 0,
  }));
  addEventListener('unhandledrejection', (e) => track('js_error', {
    message: 'promise: ' + String(e.reason?.message || e.reason || '').slice(0, 200),
  }));
  if (canSendNetwork()) {
    try { state.queue = JSON.parse(getLS(K_QUEUE) || '[]').slice(-MAX_UNSENT); } catch {}
  }
  addEventListener('online', () => flush(false));
  startSession('open');
}

export const analytics = {
  track,
  flush,
  pacificDay,
  setScreen(s) { state.screen = s; },
  setBoard(b) { state.board = b; },
  isOn: isUserEnabled,
  willSendNetwork: canSendNetwork,
  canConfigure: () => !!CONFIG.posthogKey && !dnt,
  setOptOut(off) {
    setLS(K_OPT, off ? 'off' : 'on');
    if (off) { state.queue = []; dropUnsent(); }
  },
  buffer: state.buffer,
};
