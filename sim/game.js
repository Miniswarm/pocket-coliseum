// Run state: shop, economy, merging, relics, enemy teams. No DOM.
// The UI and the harness call the same functions.
import { UNITS, UNIT, RELICS, RELIC, SHOP_ODDS, TUNING } from '../data/content.js';
import { makeRng } from './rng.js';
import { CURVE } from '../data/curve.js';
import { runBattle } from './battle.js';

// state.owned: [{ uid, id, star, pos: null (bench) | {col,row} }]
export function newRun(seed = 1, { firstRun = false, encore = 0 } = {}) {
  const s = {
    encore, seed, rand: makeRng(seed), battle: 1, gold: 0, hearts: TUNING.hearts, wins: 0, streak: 0,
    relics: [], relicChoices: null, owned: [], shop: [], nextUid: 1, rerolls: 0,
    over: false, champion: false,
  };
  startPrep(s);
  // Scripted opening: three squires in the first shop, so a star-up happens in the first minute.
  if (firstRun) s.shop = ['squire', 'squire', 'squire', 'archer', 'pup'];
  return s;
}

export const runRule = (s, key, base) =>
  s.relics.reduce((v, r) => (RELIC[r].run && key in RELIC[r].run ? RELIC[r].run[key] : v), base);

export const teamCap = s => Math.min(8, 3 + Math.floor(s.battle / 2));
export const deployRows = s => (s.battle > 5 ? [4, 5, 6] : [4, 5]);

export function income(s) {
  const interest = Math.min(runRule(s, 'interestCap', 5), Math.floor(s.gold / 10));
  const streak = Math.min(3, Math.max(0, Math.abs(s.streak) - 1));
  return TUNING.baseGold + interest + streak + runRule(s, 'income', 0);
}

function startPrep(s) {
  s.gold += income(s);
  s.rerolls = 0;
  rollShop(s);
}

function rollShop(s) {
  const odds = SHOP_ODDS[s.battle - 1];
  s.shop = Array.from({ length: 5 }, () => {
    let r = s.rand() * 100, tier = 0;
    while (tier < 4 && r >= odds[tier]) { r -= odds[tier]; tier++; }
    return s.rand.pick(UNITS.filter(d => d.cost === tier + 1)).id;
  });
}

export const rerollCost = s => (s.rerolls < runRule(s, 'freeReroll', 0) ? 0 : TUNING.rerollCost);

export function reroll(s) {
  const cost = rerollCost(s);
  if (s.over || s.gold < cost) return false;
  s.gold -= cost;
  s.rerolls++;
  rollShop(s);
  return true;
}

const bench = s => s.owned.filter(p => !p.pos);

export function buy(s, slot) {
  const id = s.shop[slot];
  if (s.over || !id || s.gold < UNIT[id].cost) return false;
  const completesMerge = s.owned.filter(p => p.id === id && p.star === 1).length >= 2;
  if (bench(s).length >= TUNING.benchSize && !completesMerge) return false;
  s.gold -= UNIT[id].cost;
  s.shop[slot] = null;
  s.owned.push({ uid: s.nextUid++, id, star: 1, pos: null });
  merge(s, id);
  return true;
}

// Three of the same unit and star become one of the next star. A fielded copy keeps its place.
function merge(s, id) {
  for (const star of [1, 2]) {
    const same = s.owned.filter(p => p.id === id && p.star === star);
    if (same.length < 3) continue;
    same.sort((a, b) => (b.pos ? 1 : 0) - (a.pos ? 1 : 0));
    const [keep, ...used] = same.slice(0, 3);
    keep.star++;
    s.owned = s.owned.filter(p => !used.includes(p));
  }
}

export const sellValue = p => UNIT[p.id].cost * [1, 3, 9][p.star - 1];

export function sell(s, uid) {
  const p = s.owned.find(x => x.uid === uid);
  if (s.over || !p) return false;
  s.gold += sellValue(p);
  s.owned = s.owned.filter(x => x !== p);
  return true;
}

// Move a unit to a board cell (swapping with whoever is there) or to the bench (pos = null).
export function place(s, uid, pos) {
  const p = s.owned.find(x => x.uid === uid);
  if (s.over || !p) return false;
  if (!pos) {
    if (p.pos && bench(s).length >= TUNING.benchSize) return false;
    p.pos = null;
    return true;
  }
  if (!deployRows(s).includes(pos.row) || pos.col < 0 || pos.col >= TUNING.cols) return false;
  const other = s.owned.find(x => x !== p && x.pos && x.pos.col === pos.col && x.pos.row === pos.row);
  if (other) other.pos = p.pos;
  else if (!p.pos && s.owned.filter(x => x.pos).length >= teamCap(s)) return false;
  p.pos = { col: pos.col, row: pos.row };
  return true;
}

// Default formation, used for enemies and by the harness: short range in front, long range behind.
export function autoFormation(list, frontRow, step) {
  const columns = [3, 4, 2, 5, 1, 6, 0, 7];
  const used = [0, 0, 0];
  return list.map(p => {
    const rng = UNIT[p.id].rng;
    let depth = rng <= 1 ? 0 : rng === 2 ? 1 : 2;
    if (depth === 2 && step.rows < 3) depth = 1;
    while (used[depth] >= 8) depth = (depth + 1) % step.rows;
    return { id: p.id, star: p.star, col: columns[used[depth]++], row: frontRow + depth * step.dir };
  });
}

// Enemy team for battle n. Depends only on (seed, n), so retries and shared seeds see the same team.
export function enemyTeam(seed, n, strength = CURVE[n - 1].budget) {
  const rand = makeRng((seed ^ Math.imul(n, 0x9E3779B1)) >>> 0);
  const cap = Math.min(8, 1 + Math.ceil(n * 0.7));
  const maxCost = Math.min(5, 1 + Math.floor(n / 2));
  const pool = UNITS.filter(d => d.cost <= maxCost);
  let budget = strength;
  const team = [];
  while (team.length < cap) {
    const options = pool.filter(d => d.cost <= budget);
    if (!options.length) break;
    // First pick is melee so there is always a front line.
    const front = options.filter(d => d.rng <= 1);
    const d = rand.pick(!team.length && front.length ? front : options);
    budget -= d.cost;
    team.push({ id: d.id, star: 1 });
  }
  // Spend what is left on star-ups (a 2-star costs two more copies).
  for (const p of [...team].sort((a, b) => UNIT[a.id].cost - UNIT[b.id].cost)) {
    const price = UNIT[p.id].cost * 2;
    if (budget >= price) { p.star = 2; budget -= price; }
  }
  return autoFormation(team, 3, { dir: -1, rows: 3 });
}

export const boardPieces = s =>
  s.owned.filter(p => p.pos).map(p => ({ id: p.id, star: p.star, col: p.pos.col, row: p.pos.row }));

// Everything the renderer needs to animate the next battle: pass to createBattle().
export function battleSetup(s) {
  return {
    player: boardPieces(s),
    enemy: enemyTeam(s.seed, s.battle),
    opts: {
      seed: (s.seed * 31 + s.battle * 7 + s.hearts) >>> 0,
      relics: s.relics,
      // Each Encore tier (unlocked by winning a run) makes every rival 8% stronger.
      enemyMult: CURVE[s.battle - 1].mult * (1 + 0.08 * s.encore),
    },
  };
}

// Apply a finished battle to the run.
export function finishBattle(s, won) {
  const n = s.battle;
  if (won) { s.wins++; s.streak = Math.max(1, s.streak + 1); }
  else { s.hearts--; s.streak = Math.min(-1, s.streak - 1); }
  if (s.hearts <= 0) { s.over = true; return; }
  if (n === TUNING.battles) {
    if (won) { s.over = true; s.champion = true; return; }
  } else s.battle++;
  if ([3, 6, 9].includes(n) && s.battle !== n) s.relicChoices = offerRelics(s);
  startPrep(s);
}

function offerRelics(s) {
  const pool = RELICS.filter(r => !s.relics.includes(r.id)).map(r => r.id);
  return Array.from({ length: 3 }, () => pool.splice(s.rand.int(pool.length), 1)[0]);
}

export function takeRelic(s, id) {
  if (!s.relicChoices?.includes(id)) return false;
  s.relics.push(id);
  s.relicChoices = null;
  s.hearts += RELIC[id].run?.hearts || 0;
  s.gold += RELIC[id].run?.income || 0;
  return true;
}

export function fight(s) {
  const { player, enemy, opts } = battleSetup(s);
  const result = runBattle(player, enemy, opts);
  finishBattle(s, result.winner === 0);
  return result;
}

export const score = s => s.wins * (100 + 25 * s.encore) + s.gold + s.owned.filter(p => p.star > 1).length * 25;
