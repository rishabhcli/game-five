// Fits the pick model on Jul-Dec 2025 and writes web/engine/weights.js. 2026 stays untouched for the backtest.
import { readFile, writeFile } from 'node:fs/promises';
import { unpack } from '../web/engine/dataset.js';
import { walk, completeSeries } from './walk.mjs';
import { PoolModel, OPEN_FEATURES, FEATURES as LEGACY } from '../web/engine/pool-model.js';

const validating = process.argv.includes('--validate');
const opening = !process.argv.includes('--legacy');
const FEATURES = opening ? OPEN_FEATURES : LEGACY;
const [FROM, TO] = ['2025-07-01', validating ? '2025-10-01' : '2026-01-01'];
const games = unpack(JSON.parse(await readFile('web/data/games.json', 'utf8')));
const model = new PoolModel();
const series = completeSeries(games);
const samples = [];
let missed = 0;
walk(games, model, TO, (g, burned) => {
  if (g.date < FROM || !g.fearless || (opening && !series.has(g.series))) return;
  const excluded = opening ? burned : new Set([...burned, ...g.first.bans, ...g.second.bans].filter(Boolean));
  for (const side of [g.first, g.second]) side.comp.forEach((champion, role) => {
    const rows = model.candidates(side.players[role], role, { date: g.date, league: g.league, patch: g.patch, n: g.n, excluded, opening });
    const y = rows.findIndex((r) => r.champion === champion);
    if (y >= 0) samples.push({ y, X: rows.map((r) => r.x) });
    else missed++;
  });
});

// Full-batch Newton steps: the loss is convex and there are only a handful of weights.
const K = FEATURES.length;
const RIDGE = 1e-3;
let w = new Array(K).fill(0.2);
const solve = (A, b) => {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < K; i++) {
    let p = i; for (let r = i + 1; r < K; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < K; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= K; c++) M[r][c] -= f * M[i][c]; }
  }
  return M.map((r, i) => r[K] / r[i]);
};
let H;
for (let step = 0; step < 25; step++) {
  let loss = 0;
  const g = new Array(K).fill(0);
  H = Array.from({ length: K }, (_, i) => { const r = new Array(K).fill(0); r[i] = RIDGE * samples.length; return r; });
  for (const { y, X } of samples) {
    const s = X.map((x) => x.reduce((a, v, i) => a + v * w[i], 0));
    const m = Math.max(...s);
    const e = s.map((v) => Math.exp(v - m));
    const z = e.reduce((a, b) => a + b, 0);
    loss -= Math.log(e[y] / z);
    const mean = new Array(K).fill(0);
    X.forEach((x, j) => { const p = e[j] / z; for (let i = 0; i < K; i++) mean[i] += p * x[i]; });
    X.forEach((x, j) => { const p = e[j] / z; for (let i = 0; i < K; i++) for (let k = 0; k < K; k++) H[i][k] += p * (x[i] - mean[i]) * (x[k] - mean[k]); });
    for (let i = 0; i < K; i++) g[i] += mean[i] - X[y][i];
  }
  for (let i = 0; i < K; i++) g[i] += RIDGE * samples.length * w[i];
  const d = solve(H, g);
  w = w.map((v, i) => v - d[i]);
  if (step % 3 === 0 || Math.max(...d.map(Math.abs)) < 1e-6) console.log(`step ${step} logloss ${(loss / samples.length).toFixed(4)}`);
  if (Math.max(...d.map(Math.abs)) < 1e-6) break;
}
const se = FEATURES.map((_, i) => { const b = new Array(K).fill(0); b[i] = 1; return Math.sqrt(solve(H, b)[i]); });
console.table(FEATURES.map((f, i) => ({ feature: f, weight: +w[i].toFixed(3), stdErr: +se[i].toFixed(3), z: +(w[i] / se[i]).toFixed(1) })));
const rounded = w.map(v => +v.toFixed(4));
console.log({ samples: samples.length, missed, rounded });
if (validating) {
  const evaluation = new PoolModel(rounded);
  let loss = 0, hits = 0, count = 0;
  walk(games, evaluation, '2026-01-01', (g, excluded) => {
    if (g.date < TO || !series.has(g.series)) return;
    for (const side of [g.first, g.second]) side.comp.forEach((champion, role) => {
      const dist = evaluation.distribution(side.players[role], role, { date:g.date, league:g.league, patch:g.patch, n:g.n, excluded });
      const rank = dist.findIndex(d => d.champion === champion);
      if (rank >= 0 && rank < 5) hits++;
      loss -= Math.log(Math.max(1e-6, dist[rank]?.p ?? 0)); count++;
    });
  });
  console.log('Oct-Dec 2025, no bans', { opening, count, loss: loss/count, top5: hits/count });
} else {
  const file = opening ? 'opening' : 'weights';
  const comment = '// Fitted by scripts/fit.mjs, ' + FROM + ' to ' + TO + ' exclusive. ' + samples.length + ' picks, ' + missed + ' outside the candidate set.\n';
  await writeFile('web/engine/' + file + '.js', comment + 'export const WEIGHTS = ' + JSON.stringify(rounded) + ';\n');
}
