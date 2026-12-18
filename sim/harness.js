// Self-play balance harness. node sim/harness.js --games 2000 [--policy greedy|random] [--seed 1]
// Prints one JSON report. Targets: greedy bot is champion in 15-35% of runs, win rate falls
// smoothly from battle 1 to 10; no unit far below or above the others.
import { UNITS, UNIT } from '../data/content.js';
import * as G from './game.js';
import { makeRng } from './rng.js';
import { shop, deploy } from './bot.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : fallback;
};

const games = Number(arg('games', 1000));
const policy = arg('policy', 'greedy');
const base = Number(arg('seed', 1));

const perUnit = Object.fromEntries(UNITS.map(d => [d.id, { fielded: 0, wins: 0 }]));
const perBattle = Array.from({ length: 10 }, () => ({ fought: 0, won: 0, seconds: 0 }));
let champions = 0, totalWins = 0;

for (let g = 0; g < games; g++) {
  const s = G.newRun(base + g, { firstRun: false });
  const rand = makeRng(base + g + 999);
  for (let guard = 0; !s.over && guard < 20; guard++) {
    if (s.relicChoices) G.takeRelic(s, rand.pick(s.relicChoices));
    shop(s, policy, rand);
    deploy(s);
    const n = s.battle;
    const ids = new Set(G.boardPieces(s).map(p => p.id));
    const r = G.fight(s);
    const won = r.winner === 0;
    const b = perBattle[n - 1];
    b.fought++; b.won += won ? 1 : 0; b.seconds += r.ticks / 30;
    for (const id of ids) { perUnit[id].fielded++; perUnit[id].wins += won ? 1 : 0; }
  }
  champions += s.champion ? 1 : 0;
  totalWins += s.wins;
}

const round = x => Math.round(x * 1000) / 1000;
console.log(JSON.stringify({
  games, policy, championRate: round(champions / games), avgWins: round(totalWins / games),
  battles: perBattle.map((b, i) => ({
    n: i + 1, fought: b.fought,
    winRate: b.fought ? round(b.won / b.fought) : null,
    avgSeconds: b.fought ? round(b.seconds / b.fought) : null,
  })),
  units: Object.entries(perUnit)
    .map(([id, u]) => ({ id, cost: UNIT[id].cost, fielded: u.fielded, winRate: u.fielded ? round(u.wins / u.fielded) : null }))
    .sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0)),
}, null, 1));
