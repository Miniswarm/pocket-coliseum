import test from 'node:test';
import assert from 'node:assert/strict';
import { crowdRequest, REQUESTS } from './crowd.js';

const req = id => REQUESTS.find(r => r.id === id);
const unit = (uid, id, rng, hp = 100, side = 0) => ({ uid, id, rng, hp, side, summoned: false });

test('same seed and battle give the same request, and early battles only get early requests', () => {
  for (let seed = 1; seed <= 200; seed++) {
    assert.equal(crowdRequest(seed, 5).id, crowdRequest(seed, 5).id);
    assert.ok(crowdRequest(seed, 1).from <= 1);
  }
});

test('requests read the finished battle', () => {
  const facts = {
    units: [unit(1, 'squire', 1, 0), unit(2, 'archer', 4), unit(3, 'dragon', 3, 100, 1)],
    ticks: 300, dmg: new Map([[1, 50], [2, 400]]),
    board: [{ id: 'squire' }, { id: 'archer' }], cap: 3,
  };
  assert.equal(req('quick').met(facts), true);
  assert.equal(req('flawless').met(facts), false);
  assert.equal(req('backstage').met(facts), true);
  assert.equal(req('humble').met(facts), true);
  assert.equal(req('soloist').met(facts), true);
  assert.equal(req('shorthanded').met(facts), true);
  assert.equal(req('ensemble').met(facts), false);
});

test('the crowd never repeats the previous request', () => {
  for (let seed = 1; seed <= 500; seed++) {
    for (let battle = 2; battle <= 10; battle++) {
      assert.notEqual(crowdRequest(seed, battle).id, crowdRequest(seed, battle - 1).id);
    }
  }
});
