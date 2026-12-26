import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unpack} from '../web/engine/dataset.js';
import {seriesIndex} from '../web/engine/series.js';
const games = unpack(JSON.parse(readFileSync(new URL('../web/data/games.json',import.meta.url))));
const report = JSON.parse(readFileSync(new URL('../web/data/backtest.json',import.meta.url)));
const catalog = seriesIndex(games);
test('every tested series is replayable in both directions, including inactive teams', () => {
  assert.equal(catalog.records.size,report.vsRole[0].series);
  const counts = new Map();
  for (const [us,list] of catalog.teams) {
    for (const {id,them} of list) {
      const series = catalog.records.get(id);
      counts.set(id, (counts.get(id)??0)+1);
      assert.ok(series.every(g => [g.first.team,g.second.team].includes(us) && [g.first.team,g.second.team].includes(them)));
      assert.ok(us!==them);
    }
  }
  assert.equal(counts.size,catalog.records.size);
  assert.ok([...counts.values()].every(n=>n===2));
  assert.equal([...catalog.records.values()].flat().length * 10,report.results['Game Five'].all.n);
  assert.ok(catalog.replay.includes('BRION') && !catalog.plan.includes('BRION'));
});
test('the index rejects incomplete games and keeps latest first for each team', () => {
  const before = seriesIndex(games.filter(g=>g.n>1));
  assert.equal(before.records.size,0);
  for (const list of catalog.teams.values()) assert.ok(list.every((s,i)=>!i || s.date<=list[i-1].date));
});
