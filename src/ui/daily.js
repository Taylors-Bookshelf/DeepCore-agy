// The daily dig's one card: before you start, half way, and when it is over. Also sends and reads challenge links.
import { DAILY_PIECES, DAILY_STARS, PERFECT, dailyPlan, dailyShareText, dailyStars, dayLabel, oreName, readChallenge } from '../daily.js';
import { CHESTS, LADDER, nextRung } from '../rewards.js';
import { G, dailyResult, dailyStreak, getSavedDaily, piecesLeft, restoreSavedBoard, setRival, todayKey } from '../state.js';
import { analytics } from '../analytics.js';
import { pic } from './render.js';
import { paintResultStars } from './px/cards.js';
import { clearToast, showToast } from './onboarding.js';

const num = (n) => n.toLocaleString('en-US');

export function createDailyController(nav) {
  const el = (id) => document.getElementById(id);
  const dlg = el('dailyDialog');
  let day = '', out = null, leaving = false;

  // Every chest a streak can earn, so you can see what is worth coming back for
  function showLadder() {
    const n = dailyStreak(), next = nextRung(n), togo = next.day - n, dug = !!dailyResult(day);
    el('dayTrackNote').textContent = n ? `${n} day${n > 1 ? 's' : ''} in a row${dug ? '' : '. Dig today to keep it'}` : 'Dig every day for chests';
    el('dayTrack').innerHTML = LADDER.map((r, i) => {
      const last = i === LADDER.length - 1, at = last && next.day > r.day ? next.day : r.day, got = n >= at, on = at === next.day;
      const says = r.gear ? 'Deep chest and a free item' : CHESTS[r.chest].says;
      return `<li class="${got ? 'got' : on ? 'next' : ''}">${pic('icon_treasure', 24)}<span><b>${last ? `Day ${at}, then every 10` : `Day ${at}`}</b>${says}</span><i>${got ? 'Done' : on ? (togo === 1 ? (dug ? 'Tomorrow' : 'Today') : `${togo} days`) : ''}</i></li>`;
    }).join('');
  }

  // Yours beside the best there is. Every daily board can be cleared to the last block
  function showTally(shown) {
    const { blocks, ore, oreN } = dailyPlan(day), name = oreName(day);
    el('dayTally').classList.toggle('alone', !shown);
    el('dayTallyRows').innerHTML = [['Blocks cleared', shown?.cleared, blocks, ''], [name[0].toUpperCase() + name.slice(1), shown?.ore, oreN, pic(ore, 20)]]
      .map(([what, mine, best, icon]) => `<tr><th scope="row"><span>${icon}${what}</span></th><td>${mine ?? ''}</td><td>${best}</td></tr>`).join('');
  }

  // run: the dig that has just finished, if one has
  function open(forDay = todayKey(), run = null) {
    clearToast();
    day = forDay;
    out = run;
    const today = day === todayKey(), kept = dailyResult(day), saved = getSavedDaily(day);
    const shown = run || kept, stars = shown ? shown.stars : 0, rival = G.life.daily.rival?.day === day ? G.life.daily.rival.score : null;
    const sendable = shown && (!run || run.counts || !today);

    paintResultStars(el('dayStars'), stars);
    el('dayMarks').setAttribute('aria-label', `${stars} of 3 stars`);
    [...el('dayMarks').children].forEach((m, i) => { m.textContent = num(DAILY_STARS[i]); m.className = i < stars ? 'got' : ''; });

    el('dayTag').textContent = shown ? `${run && !run.counts ? 'Practice' : 'Daily dig'} · ${dayLabel(day)}` : dayLabel(day);
    el('dayTitle').textContent = shown ? shown.score === PERFECT ? 'Perfect dig!' : `${num(shown.score)} of ${num(PERFECT)}` : 'Daily dig';
    const left = run ? run.left : 0;
    el('dayNote').textContent = run && !run.counts && kept ? `Your score that counts is still ${num(kept.score)}.`
      : run?.why === 'stuck' ? `The roof came in with ${left} piece${left > 1 ? 's' : ''} to go.`
        : shown ? ''
          : saved ? `${num(saved.score)} points so far, ${piecesLeft(saved)} pieces to go.`
            : !G.life.warmupDone ? `Drag pieces into the rock and fill whole lines to clear them. Everyone gets the same ${DAILY_PIECES}.`
              : today ? `${DAILY_PIECES} pieces, the same for everyone. Your first try is the one that counts.` : `${DAILY_PIECES} pieces, the same ones your friend had.`;
    el('dayNote').hidden = !el('dayNote').textContent;

    const gap = shown && rival != null ? shown.score - rival : 0;
    el('dayRival').hidden = rival == null;
    el('dayRival').textContent = rival == null ? '' : !shown ? `Your friend dug ${num(rival)}. Beat it!`
      : gap > 0 ? `You beat your friend by ${num(gap)}!` : gap ? `Your friend is ${num(-gap)} ahead` : 'Level with your friend!';

    showTally(shown);
    el('dayTrackWrap').hidden = !today || (!!run && !run.counts);
    if (today) showLadder();

    const onBoard = G.screen === 'board';
    el('dayMainBtn').textContent = sendable ? 'Challenge a friend' : shown ? 'Dig it again' : saved ? 'Keep digging' : 'Start digging';
    el('dayMainBtn').onclick = sendable ? share : start;
    el('dayAgainBtn').hidden = !sendable;
    el('dayCloseBtn').textContent = onBoard ? 'Back home' : shown ? 'Close' : 'Not now';
    leaving = false;
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.result-card').focus({ preventScroll: true });
    analytics.track('daily_card', { day, shown: !!shown, rival: rival != null });
  }

  function start() {
    leaving = true;
    dlg.close();
    const saved = getSavedDaily(day);
    if (saved) { restoreSavedBoard(saved); nav.resumeBoard(); return; }
    nav.playDaily(day, { practice: day !== todayKey() || !!dailyResult(day), rival: G.life.daily.rival?.day === day ? G.life.daily.rival.score : null });
  }

  async function share() {
    const shown = out?.counts || !dailyResult(day) ? out : dailyResult(day);
    if (!shown) return;
    const text = dailyShareText({
      day, score: shown.score, stars: dailyStars(shown.score),
      streak: day === todayKey() ? dailyStreak() : 0, url: location.origin + location.pathname,
    });
    analytics.track('daily_share', { day, score: shown.score });
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      el('dayMainBtn').textContent = 'Copied. Paste it to a friend';
    } catch { showToast('This browser would not share or copy the link.'); }
  }

  el('dayAgainBtn').addEventListener('click', start);
  el('dayCloseBtn').addEventListener('click', () => dlg.close());
  // Any other way out of the card after a dig leads home, Escape and Android's Back included
  dlg.addEventListener('close', () => {
    if (leaving) return;
    if (G.screen === 'board' || G.screen === 'home') nav.openHome();
  });

  // A friend's link: remember the score to beat and open that day's card
  function followLink() {
    if (!location.hash.startsWith('#dig=')) return false;
    const c = readChallenge(location.hash, todayKey());
    history.replaceState(null, '', location.pathname + location.search);
    if (!c) { showToast('That challenge link is not one we can read.'); return false; }
    if (dailyResult(c.day)?.score !== c.score) setRival(c); // your own link is no challenge
    analytics.track('challenge_opened', { day: c.day, score: c.score });
    if (G.screen === 'board') nav.openHome();
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    open(c.day);
    return true;
  }
  window.addEventListener('hashchange', followLink);

  return { open, followLink };
}
