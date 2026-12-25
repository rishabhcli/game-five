// Does comfort or a used-up pool move win rate once team strength is accounted for? Logistic regression with standard errors.
import { readFile, writeFile } from 'node:fs/promises';
import { unpack, dayNumber } from '../web/engine/dataset.js';
import { PoolModel } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/weights.js';

const games = unpack(JSON.parse(await readFile('web/data/games.json', 'utf8')));
const model = new PoolModel(WEIGHTS);
const elo = new Map();
const rate = (t) => elo.get(t) ?? 1500;
const used = new Map();
const rows = [];
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
for (const g of games) {
  if (!used.has(g.series)) used.set(g.series, { set: new Set(), last: null });
  const s = used.get(g.series);
  const day = dayNumber(g.date);
  const [a, b] = [g.first, g.second];
  if (g.date >= '2025-04-01' && g.fearless) {
    const comfort = (t) => mean(t.comp.map((c, r) => Math.log1p(model.recent.get(`${t.players[r]}|${r}`)?.count(c, day) ?? 0)));
    const burned = (t) => mean(t.players.map((p, r) => model.shareOn(p, r, s.set) ?? 0));
    const left = (t) => mean(t.players.map((p, r) => {
      const table = model.recent.get(`${p}|${r}`);
      if (!table) return 0;
      let n = 0; for (const c of table.raw.keys()) if (!s.set.has(c) && table.count(c, day) >= 1) n++;
      return Math.log1p(n);
    }));
    rows.push({ n: g.n, date: g.date, y: g.winner === a.team ? 1 : 0, x: [1, (rate(a.team) - rate(b.team)) / 100, g.blue === a.team ? 1 : -1,
      comfort(a) - comfort(b), burned(a) - burned(b), left(a) - left(b), s.last === null ? 0 : s.last === a.team ? 1 : -1] });
  }
  const e = 1 / (1 + 10 ** ((rate(b.team) - rate(a.team)) / 400));
  const y = g.winner === a.team ? 1 : 0;
  elo.set(a.team, rate(a.team) + 24 * (y - e)); elo.set(b.team, rate(b.team) - 24 * (y - e));
  model.ingest(g); for (const c of [...a.comp, ...b.comp]) s.set.add(c); s.last = g.winner;
}
const NAMES = ['intercept (first pick)', 'elo gap /100', 'blue side', 'comfort of picks', 'pool burned', 'comfort picks left', 'won previous game'];
function logit(data, cols) {
  const K = cols.length; let w = new Array(K).fill(0); let cov;
  for (let it = 0; it < 30; it++) {
    const H = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => (i === j ? 1e-6 : 0))); const g = new Array(K).fill(0);
    for (const r of data) { const x = cols.map((c) => r.x[c]); const p = 1 / (1 + Math.exp(-x.reduce((a, v, i) => a + v * w[i], 0)));
      for (let i = 0; i < K; i++) { g[i] += (r.y - p) * x[i]; for (let j = 0; j < K; j++) H[i][j] += p * (1 - p) * x[i] * x[j]; } }
    cov = inv(H); const d = cov.map((r) => r.reduce((a, v, i) => a + v * g[i], 0)); w = w.map((v, i) => v + d[i]);
    if (Math.max(...d.map(Math.abs)) < 1e-8) break;
  }
  return cols.map((c, i) => ({ term: NAMES[c], coef: +w[i].toFixed(3), se: +Math.sqrt(cov[i][i]).toFixed(3), z: +(w[i] / Math.sqrt(cov[i][i])).toFixed(2) }));
}
function inv(A) { const n = A.length; const M = A.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) { let p = i; for (let r = i; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i]; M[i] = M[i].map((v) => v / d);
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i]; M[r] = M[r].map((v, c) => v - f * M[i][c]); } } return M.map((r) => r.slice(n)); }
const out = {};
// In 2025 the first-pick team was always on blue side, so those two terms cannot be told apart that year.
const before2026 = rows.filter((r) => r.date < '2026-01-01');
const in2026 = rows.filter((r) => r.date >= '2026-01-01');
for (const [name, data, cols] of [['2025', before2026, [1, 2, 3]], ['2026, held out', in2026, [0, 1, 2, 3]], ['all games', rows, [0, 1, 2, 3]], ['games 2+', rows.filter((r) => r.n >= 2), [0, 1, 2, 3, 4, 5, 6]], ['games 3+', rows.filter((r) => r.n >= 3), [0, 1, 2, 3, 4, 5, 6]], ['games 4-5', rows.filter((r) => r.n >= 4), [0, 1, 2, 3, 4, 5, 6]]]) {
  out[name] = { games: data.length, terms: logit(data, cols) }; console.log(`\n${name} (${data.length})`); console.table(out[name].terms);
}
const weightsOf = (name) => out[name].terms.map((t) => t.coef);
const loss = (w, cols) => in2026.reduce((sum, r) => { const z = cols.reduce((a, c, i) => a + r.x[c] * w[i], 0); return sum + Math.log(1 + Math.exp(r.y ? -z : z)); }, 0) / in2026.length;
const plain = logit(before2026, [1, 2]).map((t) => t.coef);
out.heldOut = { games: in2026.length, withoutComfort: +loss(plain, [1, 2]).toFixed(4), withComfort: +loss(weightsOf('2025'), [1, 2, 3]).toFixed(4) };
console.log('log loss on 2026', out.heldOut);
await writeFile('data/win-study.json', JSON.stringify(out, null, 1));
