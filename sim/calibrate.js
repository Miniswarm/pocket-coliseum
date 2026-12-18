// Fits the enemy curve to a target win rate per battle and rewrites data/curve.js.
// node sim/calibrate.js [--games 300]
// 1) The bot plays every game through all 10 battles (hearts never run out) and its board is saved.
// 2) For each battle, search enemy budget, then stat multiplier, for the win rate closest to target.
import { writeFileSync } from 'node:fs';
import * as G from './game.js';
import { runBattle } from './battle.js';
import { makeRng } from './rng.js';
import { shop, deploy } from './bot.js';
import { CURVE } from '../data/curve.js';

const TARGET = [0.97, 0.92, 0.87, 0.82, 0.77, 0.72, 0.67, 0.62, 0.55, 0.40];
const BUDGETS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 19, 22, 25, 28, 32, 36, 40, 45, 50, 56, 64];
const MULTS = [0.75, 0.85, 0.92, 1, 1.08, 1.16, 1.25, 1.35, 1.5];

const i = process.argv.indexOf('--games');
const games = i > -1 ? Number(process.argv[i + 1]) : 300;

const boards = Array.from({ length: 10 }, () => []);
for (let g = 0; g < games; g++) {
  // Seeds are offset so the curve is not fitted to the same games the harness tests.
  const s = G.newRun(100001 + g);
  const rand = makeRng(g + 5);
  for (let n = 1; n <= 10; n++) {
    if (s.relicChoices) G.takeRelic(s, rand.pick(s.relicChoices));
    shop(s, 'greedy', rand);
    deploy(s);
    const setup = G.battleSetup(s);
    boards[n - 1].push({ seed: s.seed, player: setup.player, opts: { seed: setup.opts.seed, relics: [...s.relics] } });
    const won = runBattle(setup.player, setup.enemy, setup.opts).winner === 0;
    s.hearts = 3;
    G.finishBattle(s, won);
  }
}

function winRate(n, budget, mult) {
  let wins = 0;
  for (const b of boards[n - 1]) {
    const enemy = G.enemyTeam(b.seed, n, budget);
    if (runBattle(b.player, enemy, { ...b.opts, enemyMult: mult }).winner === 0) wins++;
  }
  return wins / boards[n - 1].length;
}

const curve = [];
const report = [];
for (let n = 1; n <= 10; n++) {
  const target = TARGET[n - 1];
  let best = { budget: CURVE[n - 1].budget, mult: 1, rate: winRate(n, CURVE[n - 1].budget, 1) };
  const consider = (budget, mult) => {
    const rate = winRate(n, budget, mult);
    if (Math.abs(rate - target) < Math.abs(best.rate - target)) best = { budget, mult, rate };
    return rate;
  };
  for (const budget of BUDGETS) if (consider(budget, 1) < target - 0.15) break;
  const budget = best.budget;
  for (const mult of MULTS) consider(budget, mult);
  curve.push({ budget: best.budget, mult: best.mult });
  report.push({ n, target, rate: Math.round(best.rate * 1000) / 1000, budget: best.budget, mult: best.mult });
  console.log(JSON.stringify(report[n - 1]));
}

writeFileSync(new URL('../data/curve.js', import.meta.url),
  '// Enemy strength per battle 1..10. budget = gold-equivalent of the enemy team, mult = stat multiplier.\n' +
  `// Written by sim/calibrate.js from ${games} bot games.\n` +
  'export const CURVE = [\n' + curve.map(c => `  { budget: ${c.budget}, mult: ${c.mult} },`).join('\n') + '\n];\n');
console.log('wrote data/curve.js');
