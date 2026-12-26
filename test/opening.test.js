import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unpack } from '../web/engine/dataset.js';
import { PoolModel, OPEN_FEATURES } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/opening.js';
import { walk, completeSeries } from '../scripts/walk.mjs';
import { score, empty, summarize, interval } from '../scripts/score.mjs';

const mock = (series, n, date) => ({ series, n, date, fearless:true, first:{comp:['A']}, second:{comp:['B']} });
test('equal timestamps are predicted together, and the cutoff is exclusive', () => {
  const games = [mock('s',1,'01'), mock('t',1,'01'), mock('s',2,'02'), mock('s',3,'03')];
  const seen = [], got = [];
  walk(games, { ingest:g => seen.push(g) }, '03', (g, used) => got.push([seen.length,[...used]]));
  assert.deepEqual(got, [[0,[]], [0,[]], [2,['A','B']]]);
  assert.deepEqual([...completeSeries(games)], ['s']);
  assert.equal(completeSeries(games.filter(g => g.n > 1)).size,0);
});
test('new role picks still count as misses with finite loss', () => {
  const row = empty();
  score(row, [], 'missing'); score(row, [{champion:'A',p:1}], 'A');
  assert.equal(summarize(row).top5, 0.5);
  assert.equal(row.unseen, 1);
  assert.ok(Number.isFinite(row.logloss));
  assert.equal(summarize(empty()).top1,null);
});
test('series-resampled intervals are paired, deterministic and use total picks', () => {
  assert.deepEqual(interval([{n:20,delta:1},{n:40,delta:2}]),[.05,.05]);
  const rows = [{n:10,delta:1},{n:10,delta:-1},{n:30,delta:12}];
  assert.deepEqual(interval(rows), interval(rows));
});
test('opening weights and actual demo agree with the forecast saved by the walk', async () => {
  const load = async name => JSON.parse(await readFile(new URL('../web/data/'+name+'.json', import.meta.url)));
  const games = unpack(await load('games'));
  const report = await load('backtest');
  assert.deepEqual(Object.keys(report.weights), OPEN_FEATURES);
  assert.deepEqual(Object.values(report.weights), WEIGHTS);
  const series = completeSeries(games);
  const included = games.filter(g => series.has(g.series) && g.date >= report.window[0] && g.date < '2027');
  const result = report.results['Game Five'];
  assert.equal(result.all.n, included.length * 10);
  assert.equal(result.byGame[4].n, included.filter(g => g.n === 5).length * 10);
  assert.equal(report.vsRole[0].series, new Set(included.map(g => g.series)).size);
  const model = new PoolModel(WEIGHTS);
  const demo = included.find(g => g.n === 5 && g.date.startsWith('2026-10-15') && g.first.team === 'Karmine Corp');
  const excluded = new Set();
  for (const g of games) {
    if (g.date >= demo.date) break;
    model.ingest(g);
    if (g.series === demo.series) for (const c of [...g.first.comp, ...g.second.comp]) excluded.add(c);
  }
  assert.equal(excluded.size,40);
  const dist = model.distribution(demo.first.players[0],0,{...demo,excluded});
  for (const patch of ['',null]) assert.ok(model.distribution(demo.first.players[0],0,{...demo,excluded,patch}).length > 0);
  assert.ok(dist.every(d => !excluded.has(d.champion) && Number.isFinite(d.p)));
  assert.ok(Math.abs(dist.reduce((sum,d) => sum+d.p,0)-1)<1e-10);
});

test('a returning browser cannot pair the new interface with the cached first-generation report', async () => {
  const app = await readFile(new URL('../web/app.js', import.meta.url),'utf8');
  const headers = await readFile(new URL('../web/_headers', import.meta.url),'utf8');
  assert.match(app,/\?schema=2/);
  assert.match(headers,/must-revalidate/);
});
