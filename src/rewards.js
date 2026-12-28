// Chests that a streak, or a finished skeleton, earns. The daily dig and every daily puzzle keep their own streak but share this ladder.
// No branches or bone in any of them.
import { RECIPES } from './data.js';

// What can be inside: [what, fewest, most, how likely]
export const CHESTS = {
  small: { name: 'Small chest', sprite: 'icon_treasure', says: 'Coal, copper or iron', loot: [
    ['coal', 6, 10, 40], ['copper', 5, 8, 33], ['iron', 3, 6, 21], ['gold', 1, 2, 3], ['ruby', 1, 2, 2], ['emerald', 1, 1, 1],
  ] },
  miner: { name: "Miner's chest", sprite: 'icon_treasure', says: 'Gold or a few gems', loot: [
    ['gold', 3, 6, 42], ['ruby', 3, 6, 18], ['emerald', 2, 3, 13], ['diamond', 1, 2, 7], ['coal', 20, 28, 7], ['copper', 16, 22, 7], ['iron', 12, 16, 6],
  ] },
  deep: { name: 'Deep chest', sprite: 'icon_treasure', says: 'A heap of gems, or rare ore', loot: [
    ['ruby', 10, 14, 28], ['emerald', 5, 8, 28], ['diamond', 4, 6, 24], ['meteorite', 2, 4, 12], ['prismore', 2, 3, 8],
  ] },
};

// The rungs: a day in a row, its chest, and whether an item for the belt comes with it. After the last, the same again every ten days
export const LADDER = [
  { day: 3, chest: 'small' },
  { day: 7, chest: 'miner' },
  { day: 14, chest: 'deep' },
  { day: 20, chest: 'deep', gear: true },
];
const EVERY = 10, LAST = LADDER[LADDER.length - 1];

export const rungFor = (streak) => LADDER.find((r) => r.day === streak)
  || (streak > LAST.day && (streak - LAST.day) % EVERY === 0 ? { ...LAST, day: streak } : null);
// The next chest after this many days
export const nextRung = (streak) => LADDER.find((r) => r.day > streak)
  || { ...LAST, day: LAST.day + EVERY * (Math.floor((streak - LAST.day) / EVERY) + 1) };

const pick = (list, weight, rnd) => {
  let v = rnd() * list.reduce((a, x) => a + weight(x), 0);
  return list.find((x) => (v -= weight(x)) < 0) || list[list.length - 1];
};

export function openChest(kind, rnd = Math.random) {
  const [k, lo, hi] = pick(CHESTS[kind].loot, (r) => r[3], rnd);
  return { k, n: lo + Math.floor(rnd() * (hi - lo + 1)) };
}
// Anything that costs something to make: not the free bag of cheesy puffs
export const GIFTS = RECIPES.filter((r) => Object.keys(r.cost).length);
export const pickGift = (rnd = Math.random) => pick(GIFTS, () => 1, rnd);
// A finished skeleton gives one of the streak rewards, any of them
export const anyRung = (rnd = Math.random) => pick(LADDER, () => 1, rnd);
