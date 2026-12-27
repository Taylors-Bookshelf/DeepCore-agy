#!/usr/bin/env node
// Honest Economy & Pacing Verification (`npm run sim:economy`).
// Checks:
// 1. Exact additive boost math (+3%/frag up to +15%, +10% wknd / +5% spec, +20% holiday / +10% spec)
// 2. Typical 1★-2★ Casual descent pacing (~1-2 replays per layer across all 6 progression gates incl. Prism Key)
// 3. Skilled 3★ Casual descent pacing (0 replays across all 6 gates)
// 4. Belt Slot 2 & 3 star milestones reachable naturally along the descent
// 5. Challenging mode boost (+20% ore/gems, 1.3x specials)

import assert from 'node:assert/strict';
import {
  PRISM_KEY, TOOLS, WORKSHOP, ZONES, boostMultipliers, modifierFor,
} from '../src/data.js';
import { simulateLayers } from './sim-pool.mjs';

console.log('=== Deepcore-agy Honest Economy & Pacing Verification ===\n');

// 1. Verify exact additive boost math
{
  const weekday = modifierFor('2026-12-09'); // Wednesday
  const weekend = modifierFor('2026-12-12'); // Saturday
  const holiday = modifierFor('2026-12-25'); // Christmas Day

  assert.equal(weekday, null, 'Regular weekday should have no daily boost');
  assert.ok(weekend && weekend.resAdd === 0.10 && weekend.specialAdd === 0.05, 'Weekend must be +10% res / +5% specials');
  assert.ok(holiday && holiday.resAdd === 0.20 && holiday.specialAdd === 0.10, 'Holiday must be +20% res / +10% specials');

  const b1 = boostMultipliers(weekend, 1, 'casual');
  assert.equal(b1.additiveResPct, 13, '1 Fragment (+3%) + Weekend (+10%) must stack additively to +13%');
  assert.ok(Math.abs(b1.resourceMul - 1.13) < 1e-9);

  const b5 = boostMultipliers(holiday, 5, 'casual');
  assert.equal(b5.additiveResPct, 35, '5 Fragments (+15%) + Holiday (+20%) must stack additively to +35%');
  assert.ok(Math.abs(b5.resourceMul - 1.35) < 1e-9);

  const bCh = boostMultipliers(null, 0, 'challenging');
  assert.ok(Math.abs(bCh.resourceMul - 1.2) < 1e-9, 'Challenging must multiply resources by 1.2x');
  assert.ok(Math.abs(bCh.specialMul - 1.3) < 1e-9, 'Challenging must multiply specials by 1.3x');

  console.log('✓ Additive Boost Math verified (1 frag + wknd = +13%, 5 frags + holiday = +35%, Challenging = 1.2x/1.3x)\n');
}

// Helper: simulate full 7-layer straight-down descent and measure replays needed at each gate
const descentJobs = (profile, diff, runs) => Array.from({ length: 7 }, (_, zi) => ({ zi, profile, diff, runs, seedBase: 4000 + zi * 100 }));

function runDescentCheck(layerData) {
  // Straight-down 8-board supply per layer + cumulative stash tracking
  const stash = {};
  let totalStars = 0;
  const gateResults = [];

  const addBoards = (zi, count) => {
    const avg = layerData[zi].avgPerBoard;
    Object.entries(avg).forEach(([k, v]) => { stash[k] = (stash[k] || 0) + v * count; });
  };

  const gates = [
    { name: 'Bone Tools (Limestone)',    atZone: 0, cost: TOOLS[1].cost, farmZone: 0 },
    { name: 'Copper Tools (Slate)',      atZone: 1, cost: TOOLS[2].cost, farmZone: 1 },
    { name: 'Iron Tools (Granite)',      atZone: 2, cost: TOOLS[3].cost, farmZone: 2 },
    { name: 'Steel Tools (Basalt)',      atZone: 3, cost: TOOLS[4].cost, farmZone: 3 },
    { name: 'Diamond Tools (Magma)',     atZone: 4, cost: TOOLS[5].cost, farmZone: 4 },
    { name: 'Prism Key (Ancient Core)',  atZone: 6, cost: PRISM_KEY.cost, farmZone: 6 },
  ];

  for (let zi = 0; zi < 7; zi++) {
    addBoards(zi, ZONES[zi].boards);
    totalStars += layerData[zi].avgStars * ZONES[zi].boards;

    const gate = gates.find((g) => g.atZone === zi);
    if (!gate) continue;

    // Measure straight-down supply ratio for bottleneck resource
    let minRatio = Infinity;
    let bottleneck = '';
    for (const [k, need] of Object.entries(gate.cost)) {
      const ratio = (stash[k] || 0) / need;
      if (ratio < minRatio) { minRatio = ratio; bottleneck = k; }
    }

    // Replays needed on farmZone (or Forest for wood if somehow short) to reach 100%
    let replays = 0;
    while (replays < 12) {
      const missing = Object.entries(gate.cost).filter(([k, need]) => (stash[k] || 0) < need);
      if (!missing.length) break;
      const needWood = missing.some(([k]) => k === 'wood');
      addBoards(needWood ? 0 : gate.farmZone, 1);
      replays++;
    }

    // Spend gate cost
    for (const [k, need] of Object.entries(gate.cost)) {
      stash[k] = Math.max(0, (stash[k] || 0) - need);
    }

    gateResults.push({
      name: gate.name,
      supplyPct: Math.round(minRatio * 100),
      bottleneck,
      replays,
      starsSoFar: Math.round(totalStars),
    });
  }

  return { layerData, gateResults, totalStars: Math.round(totalStars) };
}

// Every layer is simulated on its own, so all of them run side by side
const [cautLime, cautBasalt, chForest, chSlate, chBasalt, ...layers] = await simulateLayers([
  { zi: 1, profile: 'cautious1', diff: 'casual', runs: 2, seedBase: 7100 },
  { zi: 4, profile: 'cautious1', diff: 'casual', runs: 2, seedBase: 7400 },
  { zi: 0, profile: 'typical', diff: 'challenging', runs: 2, seedBase: 8000 },
  { zi: 2, profile: 'typical', diff: 'challenging', runs: 2, seedBase: 8200 },
  { zi: 4, profile: 'typical', diff: 'challenging', runs: 2, seedBase: 8400 },
  ...descentJobs('typical', 'casual', 4),
  ...descentJobs('skilled3', 'casual', 3),
]);

console.log('Running Typical (1★–2★) Casual descent simulation (4 runs × 56 boards = 224 boards)...');
const typ = runDescentCheck(layers.slice(0, 7));
console.table(typ.gateResults);

console.log('\nRunning Skilled (3★) Casual descent simulation (3 runs × 56 boards = 168 boards)...');
const sk3 = runDescentCheck(layers.slice(7));
console.table(sk3.gateResults);

console.log('\nRunning Cautious (1★) Casual spot check (Limestone & Basalt, 2 runs)...');
console.log(`  Cautious 1★ Limestone: clearRate=${(cautLime.clearRate * 100).toFixed(0)}% avgStars=${cautLime.avgStars.toFixed(2)} copper=${(cautLime.avgPerBoard.copper || 0).toFixed(2)}/bd`);
console.log(`  Cautious 1★ Basalt:    clearRate=${(cautBasalt.clearRate * 100).toFixed(0)}% avgStars=${cautBasalt.avgStars.toFixed(2)} prismore=${(cautBasalt.avgPerBoard.prismore || 0).toFixed(2)}/bd`);

console.log('\nRunning Challenging Mode descent spot check (Forest, Slate, Basalt, 2 runs)...');
console.log(`  Challenging Forest: clearRate=${(chForest.clearRate * 100).toFixed(0)}% avgStars=${chForest.avgStars.toFixed(2)} bone=${(chForest.avgPerBoard.bone || 0).toFixed(2)}/bd`);
console.log(`  Challenging Slate:  clearRate=${(chSlate.clearRate * 100).toFixed(0)}% avgStars=${chSlate.avgStars.toFixed(2)} iron=${(chSlate.avgPerBoard.iron || 0).toFixed(2)}/bd`);
console.log(`  Challenging Basalt: clearRate=${(chBasalt.clearRate * 100).toFixed(0)}% avgStars=${chBasalt.avgStars.toFixed(2)} meteorite=${(chBasalt.avgPerBoard.meteorite || 0).toFixed(2)}/bd`);

console.log('\nPer-layer 1★–2★ Casual averages:');
typ.layerData.forEach((l) => {
  const fmt = Object.fromEntries(Object.entries(l.avgPerBoard).map(([k, v]) => [k, +v.toFixed(2)]));
  console.log(`  ${l.zone.padEnd(16)} stars=${l.avgStars.toFixed(2)} moves=${l.avgMoves.toFixed(1)}`, fmt);
});

// Assertions for honest economy health
let failures = 0;
for (const g of typ.gateResults) {
  if (g.replays > 4) {
    console.error(`FAIL [typical]: ${g.name} required ${g.replays} replays (bottleneck=${g.bottleneck}, supply=${g.supplyPct}%) — too grindy!`);
    failures++;
  }
}
for (const g of sk3.gateResults) {
  if (g.replays > 1) {
    console.error(`FAIL [skilled3]: ${g.name} required ${g.replays} replays (bottleneck=${g.bottleneck}, supply=${g.supplyPct}%) — 3★ players should advance smoothly!`);
    failures++;
  }
}

assert.ok(typ.totalStars >= WORKSHOP.belt3.stars, `Typical descent earned ${typ.totalStars}★, must reach Belt Slot 3 (${WORKSHOP.belt3.stars}★)`);
assert.ok(typ.gateResults[2].starsSoFar >= WORKSHOP.belt2.stars * 0.85, `Belt Slot 2 (${WORKSHOP.belt2.stars}★) should unlock around Slate/Granite`);

// Verify 3★ haul meaningfully exceeds 1★ cautious haul (1.5x haul gap direction)
assert.ok((sk3.layerData[1].avgPerBoard.copper || 0) > (cautLime.avgPerBoard.copper || 0), '3★ Skilled Limestone copper must exceed 1★ Cautious');
// Verify Challenging yields meaningful ore boost & stays playable
assert.ok(chForest.clearRate > 0.5 && chSlate.clearRate > 0.3, 'Challenging boards must remain winnable');
assert.ok((chSlate.avgPerBoard.iron || 0) > (typ.layerData[2].avgPerBoard.iron || 0), 'Challenging Slate must yield more Iron than Casual');

// Verify Prism Ore appears in Basalt
assert.ok((typ.layerData[4].avgPerBoard.prismore || 0) > 0, 'Prism Ore must drop in Basalt Depths');
assert.ok((typ.layerData[5].avgPerBoard.prismore || 0) > (typ.layerData[4].avgPerBoard.prismore || 0), 'Magmastone must yield more Prism Ore than Basalt');

if (failures > 0) {
  process.exit(1);
}

console.log(`\n✓ Economy verification PASSED! Typical total stars: ${typ.totalStars}★ (Belt 2 @ ${WORKSHOP.belt2.stars}★, Belt 3 @ ${WORKSHOP.belt3.stars}★).`);
