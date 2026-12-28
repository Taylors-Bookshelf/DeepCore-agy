// A chest that a streak or a finished skeleton earned, opened with a tap anywhere in the game.
// What is in it is already at camp or on the belt; this is only the unwrapping
import { DROPS, MATS, STASH_KEYS } from '../data.js';
import { CHESTS } from '../rewards.js';
import { G } from '../state.js';
import { SND } from '../audio.js';
import { pic } from './render.js';
import { picUrl } from './px/engine.js';
import { RAY_FRAMES, rays } from './px/cards.js';

export function createChestController() {
  const dlg = document.getElementById('chestDialog'), body = document.getElementById('chestBody');
  let timers = [], spinner = 0, state = '', done = null;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  function gearHtml({ m, slot, parts }) {
    if (!parts) return `<p class="chest-gear">${pic(m, 32)}<span><b>${MATS[m].name}</b>${slot >= 0 ? 'It is on your belt.' : ''}</span></p>`;
    const chips = STASH_KEYS.filter((k) => parts[k]).map((k) => `<span class="haul-item" role="img" aria-label="${parts[k]} ${DROPS[k][0]}">${pic(k, 20)}<b>+${parts[k]}</b></span>`).join('');
    return `<p class="chest-gear">${pic(m, 32)}<span><b>${MATS[m].name}</b>Your belt is full, so you get what it is made of.</span></p><div class="haul">${chips}</div>`;
  }

  // Resolves once it has been opened and put away
  function open(title, reward) {
    if (!reward) return Promise.resolve();
    const { chest, k, n, gear } = reward, reduce = !!G.settings.reduce;
    body.innerHTML = `
      <strong id="chestTitle" class="sr-title sign-t">${title}</strong>
      <button type="button" class="sr-stage falling" id="chestStage" aria-label="Open the chest">
        <canvas class="sr-rays" width="210" height="210" aria-hidden="true"></canvas>
        <img id="chestImg" src="${picUrl('icon_treasure', 96)}" alt="" class="pix sr-hero">
        <span id="chestLoot" class="sr-loot-wrap" hidden>${pic(k, 32).repeat(Math.min(5, n))}</span>
        <img id="chestFront" src="${picUrl('icon_treasure_open_front', 96)}" alt="" class="pix sr-front-wall" hidden>
      </button>
      <span id="chestSay" class="sr-say sr-gain" aria-live="polite">${CHESTS[chest].name}</span>
      <div id="chestMore" class="chest-more" aria-live="polite"></div>`;
    state = 'falling';
    if (!dlg.open) dlg.showModal();
    const stage = document.getElementById('chestStage'), ray = body.querySelector('.sr-rays').getContext('2d');
    let frame = 0;
    const turn = () => { ray.clearRect(0, 0, 210, 210); ray.drawImage(rays(frame), 0, 0); frame = (frame + 1) % RAY_FRAMES; };
    const spin = (ms) => { clearInterval(spinner); if (!reduce) spinner = setInterval(turn, ms); };
    later(() => {
      state = 'waiting';
      stage.classList.replace('falling', 'waiting');
      document.getElementById('chestMore').innerHTML = '<p>Tap to open</p>';
      SND.chestLand();
      turn();
      spin(150);
      stage.focus({ preventScroll: true });
    }, reduce ? 0 : 340);
    unwrap = () => {
      state = 'opened';
      stage.classList.replace('waiting', 'opened');
      document.getElementById('chestImg').src = picUrl('icon_treasure_open', 96);
      document.getElementById('chestFront').hidden = false;
      const loot = document.getElementById('chestLoot');
      loot.hidden = false;
      [...loot.children].forEach((el, i) => { el.style.animationDelay = `${i * 60}ms`; });
      document.getElementById('chestSay').textContent = `+${n} ${DROPS[k][0]}`;
      document.getElementById('chestMore').innerHTML = `${gear ? gearHtml(gear) : ''}<p>Tap to go on</p>`;
      SND.chestOpen();
      SND.find();
      spin(60);
      // A tap meant for the lid should not also put it away
      later(() => { state = 'shown'; }, reduce ? 0 : 500);
    };
    return new Promise((resolve) => { done = resolve; });
  }
  let unwrap = () => {};

  dlg.addEventListener('click', () => {
    if (state === 'waiting') unwrap();
    else if (state === 'shown') dlg.close();
  });
  dlg.addEventListener('close', () => {
    clearInterval(spinner);
    timers.forEach(clearTimeout);
    timers = [];
    state = '';
    const fn = done;
    done = null;
    fn?.();
  });
  return { open };
}
