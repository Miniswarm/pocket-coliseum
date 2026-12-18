// The self-play bot, shared by harness.js and calibrate.js.
import { UNIT } from '../data/content.js';
import * as G from './game.js';

// Strength estimate used by the greedy bot.
function value(s, p) {
  const traitMates = s.owned.filter(o => o.id !== p.id && UNIT[o.id].traits.some(t => UNIT[p.id].traits.includes(t))).length;
  return UNIT[p.id].cost * [1, 2.6, 7][p.star - 1] + Math.min(traitMates, 4) * 0.25;
}

export function deploy(s) {
  const best = [...s.owned].sort((a, b) => value(s, b) - value(s, a)).slice(0, G.teamCap(s));
  for (const p of s.owned) p.pos = null;
  const rows = G.deployRows(s).length;
  const formed = G.autoFormation(best, 4, { dir: 1, rows });
  best.forEach((p, i) => { p.pos = { col: formed[i].col, row: formed[i].row }; });
}

export function shop(s, policy, rand) {
  for (let round = 0; round < 6; round++) {
    for (let slot = 0; slot < 5; slot++) {
      const id = s.shop[slot];
      if (!id) continue;
      const copies = s.owned.filter(p => p.id === id).length;
      const want = policy === 'random'
        ? rand() < 0.5
        : copies > 0 || s.owned.length < G.teamCap(s) || UNIT[id].cost >= Math.ceil(s.battle / 2.5);
      if (want) G.buy(s, slot);
    }
    if (s.gold <= 20 || !G.reroll(s)) break;
  }
  // Keep the bench from filling: sell the weakest lone copies.
  const spare = [...s.owned].sort((a, b) => value(s, a) - value(s, b));
  let extra = s.owned.length - (G.teamCap(s) + 5);
  for (const p of spare) {
    if (extra <= 0) break;
    if (p.star === 1 && s.owned.filter(o => o.id === p.id).length === 1) { G.sell(s, p.uid); extra--; }
  }
}
