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

import { comparisonPair, outcome } from '../web/engine/decision.js';
import { emptyGame } from '../web/engine/board.js';

test('default comparison includes presence if distinct, then falls back to another open target', () => {
  const options = ['A','B','C','D'];
  assert.deepEqual(comparisonPair('B','D',['A','B'],options),['B','D']);
  assert.deepEqual(comparisonPair('D','D',['D','C'],options),['D','C']);
  assert.deepEqual(comparisonPair('D','bad',['D'],options),['D','A']);
  assert.deepEqual(comparisonPair('D','bad',['D'],['D']),['D']);
});

test('do not reveal the actual fate of opening calls until the result', () => {
  const current = emptyGame();
  current.us.picks[0]='A'; current.them.bans[0]='B';
  const result = c => outcome(current,c,'Home','Away');
  assert.equal(result('A'),null);
  current.winner='them';
  assert.equal(result('A'),'Home picked A');
  assert.equal(result('B'),'Away banned B');
  assert.equal(result('C'),'C went unused');
  assert.equal(result(null),null);
});

import { sharedFallback } from '../web/engine/decision.js';
test('one fallback cannot be drafted by both sides, and missing roles do not trigger a conflict', () => {
  const a={dist}, b={dist:dist.slice(1)};
  assert.equal(sharedFallback({target:a,own:b,champion:'A'}),'B');
  assert.equal(sharedFallback({target:a,own:b,champion:'B'}),null);
  assert.equal(sharedFallback({target:a,own:null,champion:'B'}),null);
});
