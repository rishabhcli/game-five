import { seeded } from '../web/engine/planner.js';
export const empty = () => ({ n: 0, top1: 0, top3: 0, top5: 0, logloss: 0, unseen: 0 });
export function score(acc, dist, actual) {
  const rank = dist.findIndex(d => d.champion === actual);
  acc.n++;
  if (rank < 0) acc.unseen++;
  if (rank === 0) acc.top1++;
  if (rank >= 0 && rank < 3) acc.top3++;
  if (rank >= 0 && rank < 5) acc.top5++;
  acc.logloss -= Math.log(Math.max(1e-6, dist[rank]?.p ?? 0));
  return Number(rank >= 0 && rank < 5);
}
export function summarize(a) {
  const out = { ...a };
  for (const k of ['top1', 'top3', 'top5', 'logloss']) out[k] = a.n ? +(a[k] / a.n).toFixed(5) : null;
  return out;
}

// Sample whole series, keeping both forecasts for the same picks paired.
export function interval(rows, draws = 2000) {
  const rng = seeded(26);
  const values = [];
  if (!rows.length) return null;
  for (let i = 0; i < draws; i++) {
    let delta = 0, n = 0;
    for (let j = 0; j < rows.length; j++) {
      const row = rows[Math.floor(rng() * rows.length)];
      delta += row.delta;
      n += row.n;
    }
    values.push(delta / n);
  }
  values.sort((a,b) => a - b);
  return [0.025, 0.975].map(q => +values[Math.floor(q * draws)].toFixed(5));
}
