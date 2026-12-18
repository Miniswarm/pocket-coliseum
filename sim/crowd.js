// The crowd's request: one optional goal per battle, worth bonus gold if you also win. No DOM.
// Picked from (seed, battle), so a shared seed gets the same requests.
import { UNIT } from '../data/content.js';
import { activeTraits } from './battle.js';
import { makeRng } from './rng.js';

export const CROWD_GOLD = 2;

const mine = f => f.units.filter(u => u.side === 0 && !u.summoned);
const dealt = (f, u) => f.dmg.get(u.uid) || 0;
const star = f => [...mine(f)].sort((a, b) => dealt(f, b) - dealt(f, a))[0];

// from = first battle where the request is fair to ask.
// facts: { units (finished sim), ticks, dmg: Map uid -> damage, board: pieces fielded, cap }
export const REQUESTS = [
  { id: 'quick', from: 1, text: 'A short act: win within 15 seconds.',
    met: f => f.ticks <= 15 * 30 },
  { id: 'humble', from: 2, text: 'Cheer the little guy: a 1g or 2g fighter deals the most damage.',
    met: f => !!star(f) && UNIT[star(f).id].cost <= 2 },
  { id: 'shorthanded', from: 3, text: 'Daring: win with a team slot left empty.',
    met: f => f.board.length < f.cap },
  { id: 'backstage', from: 2, text: 'Protect the artists: field ranged fighters and lose none of them.',
    met: f => {
      const ranged = mine(f).filter(u => u.rng > 1);
      return ranged.length > 0 && ranged.every(u => u.hp > 0);
    } },
  { id: 'flawless', from: 1, text: 'No tragedy: win without losing a single fighter.',
    met: f => mine(f).every(u => u.hp > 0) },
  { id: 'ensemble', from: 4, text: 'Full ensemble: win with three synergies awake.',
    met: f => Object.values(activeTraits(f.board)).filter(t => t.tier > 0).length >= 3 },
  { id: 'soloist', from: 3, text: 'Give us a hero: one fighter deals half your damage.',
    met: f => {
      const total = mine(f).reduce((n, u) => n + dealt(f, u), 0);
      return total > 0 && dealt(f, star(f)) * 2 >= total;
    } },
];

export function crowdRequest(seed, battle) {
  let last = null;
  for (let b = 1; b <= battle; b++) {
    const rand = makeRng((seed ^ Math.imul(b, 0x85EBCA6B)) >>> 0);
    last = rand.pick(REQUESTS.filter(r => r.from <= b && r !== last));
  }
  return last;
}
