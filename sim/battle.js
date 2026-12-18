// Deterministic battle simulation. No DOM. 30 ticks = 1 second.
// Renderer: const b = createBattle(player, enemy, opts); call b.step() per tick, read b.units and the
// returned events. Harness: runBattle(player, enemy, opts).
//
// A "piece" is { id, star (1..3), col (0..7), row (0..7) }. Player rows 4..7, enemy rows 0..3.
import { UNIT, TRAITS, RELIC, TUNING } from '../data/content.js';
import { makeRng } from './rng.js';

const TPS = 30;
const SUDDEN_DEATH = 30 * TPS;   // damage ramps after this
const TIME_LIMIT = 60 * TPS;     // then the player loses

export function activeTraits(pieces) {
  const seen = {};
  for (const p of pieces) for (const t of UNIT[p.id].traits) (seen[t] ??= new Set()).add(p.id);
  const out = {};
  for (const [t, set] of Object.entries(seen)) {
    out[t] = { count: set.size, tier: set.size >= 4 ? 2 : set.size >= 2 ? 1 : 0 };
  }
  return out;
}

function addMods(into, mods) {
  for (const [k, v] of Object.entries(mods)) into[k] = (into[k] || 0) + v;
}

function buildSide(pieces, side, relics, mult, nextUid) {
  const traits = activeTraits(pieces);
  const team = {};
  for (const r of relics) if (RELIC[r].mods) addMods(team, RELIC[r].mods);
  for (const [t, { tier }] of Object.entries(traits)) {
    if (tier && TRAITS[t].team) addMods(team, { [TRAITS[t].stat]: TRAITS[t].tiers[tier - 1] });
  }
  return pieces.map(p => {
    const d = UNIT[p.id];
    const m = { ...team };
    for (const t of d.traits) {
      const tier = traits[t].tier;
      if (tier && !TRAITS[t].team) addMods(m, { [TRAITS[t].stat]: TRAITS[t].tiers[tier - 1] });
    }
    const front = side === 0 ? p.row === 4 : p.row === 3;
    const star = TUNING.starMult[p.star - 1] * mult;
    const maxHp = Math.round(d.hp * star * (1 + (m.hpPct || 0) + (front ? (m.frontHpPct || 0) : 0)));
    return {
      uid: nextUid(), id: p.id, star: p.star, side, col: p.col, row: p.row,
      hp: maxHp, maxHp, shield: 0,
      atk: d.atk * star * (1 + (m.atkPct || 0)),
      rng: d.rng, as: d.as, mv: Math.max(3, Math.round(d.mv / (1 + (m.speed || 0)))),
      armor: m.armor || 0, crit: 0.05 + (m.crit || 0), dodge: 0.05,
      haste: m.haste || 0, power: 1 + (m.power || 0),
      frenzy: m.frenzy || 0, regen: m.regen || 0, killHeal: m.killHeal || 0,
      mana: m.startMana || 0, manaMax: d.ability.mana, ability: d.ability,
      atkWait: 10, moveWait: 0, summoned: false,
    };
  });
}

const dist = (a, b) => Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));

export function createBattle(player, enemy, { seed = 1, relics = [], enemyMult = 1 } = {}) {
  const rand = makeRng(seed);
  let uid = 0;
  const nextUid = () => ++uid;
  const units = [
    ...buildSide(player, 0, relics, 1, nextUid),
    ...buildSide(enemy, 1, [], enemyMult, nextUid),
  ];
  let tick = 0;
  let winner = null;
  let events = [];

  const alive = side => units.filter(x => x.hp > 0 && x.side === side);
  const occupied = (col, row) => units.some(x => x.hp > 0 && x.col === col && x.row === row);
  const nearest = (me, list) => list.reduce((best, x) => {
    if (!best) return x;
    const d = dist(me, x) - dist(me, best);
    return d < 0 || (d === 0 && x.uid < best.uid) ? x : best;
  }, null);

  function freeCellNear(c, r) {
    for (let rad = 1; rad < TUNING.cols; rad++) {
      for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
        const col = c + dc, row = r + dr;
        if (col >= 0 && col < TUNING.cols && row >= 0 && row < TUNING.rows && !occupied(col, row)) return { col, row };
      }
    }
    return null;
  }

  function damage(src, tgt, raw, kind) {
    if (tgt.hp <= 0) return;
    const ramp = tick > SUDDEN_DEATH ? 1 + (tick - SUDDEN_DEATH) / (5 * TPS) : 1;
    let amount = Math.max(1, Math.round(raw * ramp * 100 / (100 + tgt.armor)));
    const absorbed = Math.min(tgt.shield, amount);
    tgt.shield -= absorbed;
    amount -= absorbed;
    tgt.hp -= amount;
    if (tgt.manaMax) tgt.mana += 5;
    events.push({ type: 'hit', from: src.uid, to: tgt.uid, amount: amount + absorbed, kind });
    if (tgt.hp <= 0) die(src, tgt);
  }

  function die(killer, dead) {
    dead.hp = 0;
    events.push({ type: 'death', uid: dead.uid });
    if (killer.hp > 0) {
      killer.haste += killer.frenzy;
      if (killer.killHeal) heal(killer, killer.maxHp * killer.killHeal);
    }
    if (dead.ability.kind === 'summon' && !dead.summoned) {
      const cell = freeCellNear(dead.col, dead.row);
      if (!cell) return;
      const f = dead.ability.power;
      const hp = Math.round(dead.maxHp * f);
      const pup = {
        ...dead, uid: nextUid(), id: 'pup', col: cell.col, row: cell.row,
        hp, maxHp: hp, atk: dead.atk * (f + 0.2), shield: 0, mana: 0, manaMax: 0,
        ability: { mana: 0, kind: 'none', power: 0 }, atkWait: 15, moveWait: 0, summoned: true,
      };
      units.push(pup);
      events.push({ type: 'summon', uid: pup.uid });
    }
  }

  function heal(x, amount) {
    const gained = Math.min(x.maxHp - x.hp, Math.round(amount));
    if (gained <= 0) return;
    x.hp += gained;
    events.push({ type: 'heal', uid: x.uid, amount: gained });
  }

  function cast(me, tgt) {
    const { kind, power } = me.ability;
    const foes = alive(1 - me.side);
    const friends = alive(me.side);
    const value = me.atk * power * me.power;
    me.mana = 0;
    events.push({ type: 'cast', uid: me.uid, kind, to: tgt.uid });
    if (kind === 'strike') damage(me, tgt, value, 'ability');
    else if (kind === 'cleave') for (const f of foes.filter(f => dist(f, me) <= 1)) damage(me, f, value, 'ability');
    else if (kind === 'blast') for (const f of foes.filter(f => dist(f, tgt) <= 1)) damage(me, f, value, 'ability');
    else if (kind === 'shield') me.shield += Math.round(value);
    else if (kind === 'heal') {
      const hurt = friends.reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a));
      heal(hurt, value);
    } else if (kind === 'rally') for (const f of friends) f.haste = Math.max(f.haste, Math.min(2, f.haste + power * me.power * 0.5));
  }

  // Units with kind 'leap' jump to the farthest enemy as the battle opens.
  function openingLeaps() {
    for (const me of units.filter(x => x.ability.kind === 'leap')) {
      if (me.hp <= 0) continue;
      const foes = alive(1 - me.side);
      if (!foes.length) continue;
      const far = foes.reduce((a, b) => (dist(me, b) > dist(me, a) ? b : a));
      const cell = freeCellNear(far.col, far.row);
      if (!cell) continue;
      me.col = cell.col; me.row = cell.row; me.atkWait = 20;
      events.push({ type: 'leap', uid: me.uid, col: cell.col, row: cell.row });
      damage(me, far, me.atk * me.ability.power * me.power, 'ability');
    }
  }

  function stepToward(me, tgt) {
    let best = null;
    const score = (col, row) =>
      Math.max(Math.abs(col - tgt.col), Math.abs(row - tgt.row)) * 100 +
      Math.abs(col - tgt.col) + Math.abs(row - tgt.row);
    let bestScore = score(me.col, me.row);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const col = me.col + dc, row = me.row + dr;
      if (col < 0 || col >= TUNING.cols || row < 0 || row >= TUNING.rows || occupied(col, row)) continue;
      const s = score(col, row);
      if (s < bestScore) { best = { col, row }; bestScore = s; }
    }
    if (!best) return;
    me.col = best.col; me.row = best.row;
    events.push({ type: 'move', uid: me.uid, col: me.col, row: me.row });
  }

  function act(me) {
    if (me.atkWait > 0) me.atkWait -= 1 + me.haste;
    if (me.moveWait > 0) me.moveWait -= 1;
    const foes = alive(1 - me.side);
    if (!foes.length) return;
    const tgt = nearest(me, foes);
    if (dist(me, tgt) > me.rng) {
      if (me.moveWait <= 0) { stepToward(me, tgt); me.moveWait = me.mv; }
      return;
    }
    if (me.manaMax && me.mana >= me.manaMax) { cast(me, tgt); me.atkWait = me.as; return; }
    if (me.atkWait > 0) return;
    me.atkWait += me.as;
    if (me.manaMax) me.mana += 10;
    if (rand() < tgt.dodge) { events.push({ type: 'dodge', uid: tgt.uid, from: me.uid }); return; }
    const crit = rand() < me.crit;
    damage(me, tgt, me.atk * (crit ? 1.5 : 1), crit ? 'crit' : 'attack');
  }

  function checkEnd() {
    const p = alive(0).length, e = alive(1).length;
    if (!e && p) winner = 0;
    else if (!p) winner = 1;
    else if (tick >= TIME_LIMIT) winner = 1;
  }

  return {
    units,
    get tick() { return tick; },
    get winner() { return winner; },
    step() {
      events = [];
      if (winner !== null) return events;
      if (tick === 0) openingLeaps();
      tick++;
      // Alternate which side moves first so neither gets a standing advantage.
      const first = tick % 2;
      const order = [...alive(first), ...alive(1 - first)];
      for (const x of order) if (x.hp > 0) act(x);
      if (tick % TPS === 0) for (const x of units) if (x.hp > 0 && x.regen) heal(x, x.maxHp * x.regen);
      checkEnd();
      return events;
    },
  };
}

export function runBattle(player, enemy, opts) {
  const b = createBattle(player, enemy, opts);
  while (b.winner === null) b.step();
  const left = side => b.units.filter(x => x.hp > 0 && x.side === side).length;
  return { winner: b.winner, ticks: b.tick, playerLeft: left(0), enemyLeft: left(1) };
}
