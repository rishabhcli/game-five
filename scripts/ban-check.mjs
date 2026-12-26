// The same legal board and timestamp for both strategies. Never condition a call on its outcome.
import { readFile, writeFile } from 'node:fs/promises';
import { unpack } from '../web/engine/dataset.js';
import { PoolModel } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/opening.js';
import { banBoard } from '../web/engine/planner.js';
import { mostContested } from '../web/engine/decision.js';
import { walk, completeSeries } from './walk.mjs';
import { observe, paired, marginal } from './paired-bans.mjs';

const games = unpack(JSON.parse(await readFile('web/data/games.json', 'utf8')));
const model = new PoolModel(WEIGHTS);
const series = completeSeries(games);
const rows = [];
walk(games, model, '2027-01-01', (g, gone) => {
  if (g.date < '2026-01-01' || !series.has(g.series)) return;
  const context = {date:g.date, league:g.league, patch:g.patch, n:g.n, excluded:gone};
  const contested = mostContested(model, gone);
  for (const [them, us] of [[g.first, g.second], [g.second, g.first]]) {
    const [board] = banBoard(model, them.players, us.players, context, { limit:1 });
    rows.push(observe({ series:g.series, n:g.n, them, us, board, contested }));
  }
});
const buckets = { 'game 1':rows.filter(r => r.n === 1), 'game 2':rows.filter(r => r.n === 2), 'games 3-5':rows.filter(r => r.n >= 3) };
const summarize = fn => Object.fromEntries(Object.entries(buckets).map(([k,v]) => [k,fn(v)]));
const output = {
  board:summarize(v => marginal(v,'board')), contested:summarize(v => marginal(v,'contested')),
  window:['2026-01-01',games.at(-1).date.slice(0,10)], paired:paired(rows), byDepth:summarize(paired),
};
console.table({ all:output.paired.different,...Object.fromEntries(Object.entries(output.byDepth).map(([k,v])=>[k,v.different])) });
console.log(output.paired);
await writeFile('web/data/ban-check.json', JSON.stringify(output,null,1)+'\n');
