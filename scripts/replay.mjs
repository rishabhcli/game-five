// Prints what the planner would have said before each game of one series, using earlier games only.
// node scripts/replay.mjs "Karmine Corp" Cloud9 2026-10-15
import { readFile } from 'node:fs/promises';
import { unpack, shortName } from '../web/engine/dataset.js';
import { PoolModel } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/opening.js';
import { banBoard, seriesForecast, draftShifts } from '../web/engine/planner.js';

const [opp = 'Karmine Corp', us = 'Cloud9', day = '2026-10-15'] = process.argv.slice(2);
const games = unpack(JSON.parse(await readFile('web/data/games.json', 'utf8')));
const series = games.filter((g) => g.date.startsWith(day) && [g.first.team, g.second.team].includes(opp) && [g.first.team, g.second.team].includes(us));
const model = new PoolModel(WEIGHTS);
const used = new Set();
for (const g of games) {
  if (g.date > series.at(-1).date) break;
  if (series.includes(g)) {
    const them = g.first.team === opp ? g.first : g.second;
    const we = g.first.team === us ? g.first : g.second;
    const ctx = { date: g.date, league: g.league, patch: g.patch, n: g.n, excluded: new Set(used) };
    console.log(`\nGame ${g.n}, won by ${g.winner}. They played ${them.comp.join(', ')}. We banned ${we.bans.join(', ')}`);
    console.table(banBoard(model, them.players, we.players, ctx, { limit: 7 }).map((b) => ({ ban: b.champion, holder: shortName(b.player), chance: `${(b.chance * 100).toFixed(0)}%`, us: `${(b.ourChance * 100).toFixed(0)}%`, theirDrop: b.theirDrop.toFixed(2), cost: b.cost.toFixed(2), record: `${b.record.wins}-${b.record.games - b.record.wins}` })));
    const f = seriesForecast(model, them.players, we.players, { date: g.date, league: g.league, patch: g.patch, from: g.n, bestOf: 5, used: [...used] });
    for (const p of f) console.log(shortName(p.player).padEnd(10), p.games.map((x) => `G${x.n} ${(x.left * 100).toFixed(0)}% ${x.picks.slice(0, 3).map((c) => `${c.champion} ${(c.p * 100).toFixed(0)}`).join('/')}`).join(' | '));
  }
  model.ingest(g);
  if (series.includes(g)) for (const c of [...g.first.comp, ...g.second.comp]) used.add(c);
}
console.log(JSON.stringify(draftShifts(games, opp, { since: '2026-01-01', until: series[0].date }), null, 0));
