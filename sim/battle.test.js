// node --test sim/battle.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, TRAITS } from '../data/content.js';
import { runBattle, activeTraits } from './battle.js';
import * as G from './game.js';

const piece = (id, col, row, star = 1) => ({ id, star, col, row });

test('content: 18 units, every trait has at least 4 carriers', () => {
  assert.equal(UNITS.length, 18);
  for (const t of Object.keys(TRAITS)) {
    assert.ok(UNITS.filter(u => u.traits.includes(t)).length >= 4, t);
  }
  for (const u of UNITS) for (const t of u.traits) assert.ok(TRAITS[t], t);
});

test('same seed gives the same battle', () => {
  const a = [piece('knight', 3, 4), piece('archer', 3, 5)];
  const b = [piece('duelist', 3, 3), piece('witch', 3, 2)];
  assert.deepEqual(runBattle(a, b, { seed: 42 }), runBattle(a, b, { seed: 42 }));
});

test('a much stronger team wins', () => {
  const strong = [piece('warden', 3, 4, 3), piece('marksman', 3, 5, 3)];
  assert.equal(runBattle(strong, [piece('squire', 3, 3)], { seed: 1 }).winner, 0);
});

test('every unit can fight to a finish', () => {
  for (const u of UNITS) {
    const r = runBattle([piece(u.id, 3, 4)], [piece(u.id, 4, 3)], { seed: 7 });
    assert.ok(r.winner === 0 || r.winner === 1, u.id);
    assert.ok(r.ticks <= 1800, u.id);
  }
});

test('traits count unique units only', () => {
  assert.equal(activeTraits([piece('squire', 0, 4), piece('squire', 1, 4)]).bulwark.tier, 0);
  assert.equal(activeTraits([piece('squire', 0, 4), piece('knight', 1, 4)]).bulwark.tier, 1);
});

test('first run: three squires merge into a 2-star', () => {
  const s = G.newRun(5, { firstRun: true });
  assert.equal(s.gold, 5);
  for (const slot of [0, 1, 2]) assert.ok(G.buy(s, slot));
  assert.equal(s.owned.length, 1);
  assert.equal(s.owned[0].star, 2);
});

test('a run always ends', () => {
  const s = G.newRun(9);
  for (let i = 0; i < 20 && !s.over; i++) {
    if (s.relicChoices) G.takeRelic(s, s.relicChoices[0]);
    G.fight(s);   // empty board: loses
  }
  assert.ok(s.over);
  assert.equal(s.champion, false);
});
