// The primary score is available at step zero. The old all-bans view is a hindsight diagnostic only.
import { readFile, writeFile } from 'node:fs/promises';
import { unpack } from '../web/engine/dataset.js';
import { PoolModel, OPEN_FEATURES } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/opening.js';
import { WEIGHTS as legacy } from '../web/engine/weights.js';
import { walk, completeSeries } from './walk.mjs';
import { empty, score, summarize, interval } from './score.mjs';

const games = unpack(JSON.parse(await readFile('web/data/games.json', 'utf8')));
const series = completeSeries(games);
const window = ['2026-01-01', games.at(-1).date.slice(0,10)];
const model = new PoolModel(WEIGHTS);
const roleOnly = legacy.map((_,i) => Number(i === 0));
const variants = { 'Game Five': WEIGHTS, 'Original weights': legacy, 'Role meta only': roleOnly, 'Forgets the series': WEIGHTS };
const buckets = () => Array.from({ length: 6 }, empty);
const tally = Object.fromEntries(Object.keys(variants).map(k => [k, buckets()]));
const allBans = buckets();
const paired = Array.from({ length: 6 }, () => new Map());
const byRole = Array.from({ length: 5 }, empty);
const byLeague = new Map();
walk(games, model, '2027-01-01', (g, burned) => {
  if (g.date < window[0] || !g.fearless || g.n > 5) return;
  const ctx = { date:g.date, league:g.league, patch:g.patch, n:g.n, excluded:burned };
  const hindsight = new Set([...burned, ...g.first.bans, ...g.second.bans].filter(Boolean));
  for (const side of [g.first, g.second]) side.comp.forEach((actual, role) => {
    const player = side.players[role];
    model.weights = legacy;
    const old = model.distribution(player, role, { ...ctx, excluded:hindsight });
    for (const i of [0,g.n]) score(allBans[i], old, actual);
    if (!series.has(g.series)) return;
    let delta = 0;
    for (const [name, weights] of Object.entries(variants)) {
      model.weights = weights;
      const dist = model.distribution(player, role, name === 'Forgets the series' ? { ...ctx, excluded:new Set() } : ctx);
      const hit = score(tally[name][0], dist, actual);
      score(tally[name][g.n], dist, actual);
      if (name === 'Game Five') {
        delta += hit;
        score(byRole[role], dist, actual);
        if (!byLeague.has(g.league)) byLeague.set(g.league, empty());
        score(byLeague.get(g.league), dist, actual);
      } else if (name === 'Role meta only') delta -= hit;
    }
    for (const i of [0, g.n]) {
      if (!paired[i].has(g.series)) paired[i].set(g.series, { n:0, delta:0 });
      const row = paired[i].get(g.series);
      row.n++; row.delta += delta;
    }
  });
});
const report = rows => ({ all:summarize(rows[0]), byGame:rows.slice(1).map(summarize) });
const results = Object.fromEntries(Object.entries(tally).map(([key,rows]) => [key,report(rows)]));
const vsRole = paired.map(group => ({ series:group.size, ci95:interval([...group.values()]) }));
const output = { window, weights:Object.fromEntries(OPEN_FEATURES.map((f,i) => [f, WEIGHTS[i]])), results, vsRole,
  byRole:byRole.map(summarize), byLeague:Object.fromEntries([...byLeague].map(([k,v]) => [k,summarize(v)])), allBans:report(allBans) };
console.table(Object.fromEntries(Object.entries(results).map(([k,v]) => [k, { ...v.all, game5:v.byGame[4].top5 }])));
console.log('Game Five', results['Game Five'].byGame[4], 'vs role only', vsRole[0], vsRole[5], 'all bans',output.allBans.all);
await writeFile('web/data/backtest.json', JSON.stringify(output, null, 1) + '\n');
