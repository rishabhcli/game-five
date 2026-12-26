import test from 'node:test';
import assert from 'node:assert/strict';
import { alternative, grade } from '../web/engine/decision.js';
const dist = [{champion:'A',p:.5},{champion:'B',p:.3},{champion:'C',p:.2}];
test('ban preview removes only the selected champion without changing the board', () => {
  assert.deepEqual(alternative(dist,'A'),{champion:'B',p:.6});
  assert.equal(alternative(dist,'B').champion,'A');
  assert.equal(alternative(dist.slice(0,1),'A'),null);
  assert.equal(dist[0].p,.5);
});
test('scorecard uses roles, counts rank five and marks unseen picks as misses', () => {
  const choices = 'ABCDEF'.split('').map(champion => ({champion}));
  const score = grade([2,0,1].map(role => ({role,dist:choices})),['E','F','X']);
  assert.equal(score.hits,1);
  assert.deepEqual(score.rows.map(r=>r.rank), [null,5,6]);
});
