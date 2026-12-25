// Walk-forward test: before every game, predict all ten champions from earlier games only, then compare.
// Weights come from 2025 (scripts/fit.mjs); every game scored here is from 2026. Results go to web/data/backtest.json.
import { readFile, writeFile } from 'node:fs/promises';
import { unpack } from '../web/engine/dataset.js';
import { PoolModel, FEATURES } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/weights.js';

const games = unpack(JSON.parse(await readFile('web/data/games.json', 'utf8')));

const blank = () => ({ n: 0, top1: 0, top3: 0, top5: 0, logloss: 0 });
const score = (acc, dist, actual) => {
  const rank = dist.findIndex((d) => d.champion === actual);
  acc.n++;
  if (rank === 0) acc.top1++;
  if (rank >= 0 && rank < 3) acc.top3++;
  if (rank >= 0 && rank < 5) acc.top5++;
  acc.logloss -= Math.log(rank >= 0 ? Math.max(dist[rank].p, 1e-6) : 1e-6);
};
const finish = (a) => ({ n: a.n, top1: +(a.top1 / a.n).toFixed(4), top3: +(a.top3 / a.n).toFixed(4), top5: +(a.top5 / a.n).toFixed(4), logloss: +(a.logloss / a.n).toFixed(4) });

/** variants: name -> {weights, excluded(burned, bans)} */
function run(variants, from, to) {
  const models = Object.fromEntries(Object.entries(variants).map(([k, v]) => [k, new PoolModel(v.weights)]));
  const out = Object.fromEntries(Object.keys(variants).map((k) => [k, Array.from({ length: 6 }, blank)]));
  const used = new Map();
  for (const g of games) {
    if (g.date >= to) break;
    if (!used.has(g.series)) used.set(g.series, new Set());
    const burned = used.get(g.series);
    if (g.date >= from && g.fearless && g.n <= 5) {
      const bans = [...g.first.bans, ...g.second.bans].filter(Boolean);
      for (const [name, v] of Object.entries(variants)) {
        const excluded = v.excluded(burned, bans);
        for (const side of [g.first, g.second]) side.comp.forEach((champion, role) => {
          const dist = models[name].distribution(side.players[role], role, { date: g.date, league: g.league, n: v.flat ? 1 : g.n, excluded });
          score(out[name][0], dist, champion);
          score(out[name][g.n], dist, champion);
        });
      }
    }
    for (const m of Object.values(models)) m.ingest(g);
    for (const c of [...g.first.comp, ...g.second.comp]) burned.add(c);
  }
  return Object.fromEntries(Object.entries(out).map(([k, rows]) => [k, { all: finish(rows[0]), byGame: rows.slice(1).map(finish) }]));
}

const full = (burned, bans) => new Set([...burned, ...bans]);
const bansOnly = (_, bans) => new Set(bans);

const only = (...names) => FEATURES.map((f, i) => (names.includes(f) ? WEIGHTS[i] : 0));

const res = run({
  'Game Five': { weights: WEIGHTS, excluded: full },
  'Forgets the series': { weights: WEIGHTS, excluded: bansOnly, flat: true },
  'Role meta only': { weights: only('roleMeta').map((w) => (w ? 1 : 0)), excluded: full },
  'Player history only': { weights: only('recentPool').map((w) => (w ? 1 : 0)), excluded: full },
}, '2026-01-01', '2027-01-01');
for (const [k, v] of Object.entries(res)) { console.log(`\n${k}`); console.table({ all: v.all, ...Object.fromEntries(v.byGame.map((g, i) => [`game ${i + 1}`, g])) }); }
await writeFile('web/data/backtest.json', JSON.stringify({ window: ['2026-01-01', games.at(-1).date.slice(0, 10)], weights: Object.fromEntries(FEATURES.map((f, i) => [f, WEIGHTS[i]])), results: res }, null, 1));
