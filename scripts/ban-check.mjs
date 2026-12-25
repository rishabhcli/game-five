// If the board's first suggestion is left open, how often does the opponent actually pick it?
// Compared with the simplest rule a coach could use: ban the most contested champion still legal.
import { readFile, writeFile } from 'node:fs/promises';
import { unpack } from '../web/engine/dataset.js';
import { PoolModel } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/weights.js';
import { banBoard } from '../web/engine/planner.js';

const games = unpack(JSON.parse(await readFile('web/data/games.json', 'utf8')));
const model = new PoolModel(WEIGHTS);
const used = new Map();
const blank = () => ({ open: 0, picked: 0, banned: 0, onTarget: 0 });
const tally = { board: { 'game 1': blank(), 'game 2': blank(), 'games 3-5': blank() }, contested: { 'game 1': blank(), 'game 2': blank(), 'games 3-5': blank() } };
for (const g of games) {
  if (!used.has(g.series)) used.set(g.series, new Set());
  const gone = used.get(g.series);
  if (g.date >= '2026-01-01' && g.fearless && g.n <= 5) {
    const bucket = g.n === 1 ? 'game 1' : g.n === 2 ? 'game 2' : 'games 3-5';
    const banned = new Set([...g.first.bans, ...g.second.bans].filter(Boolean));
    const contested = [...model.presence.raw].filter(([c]) => !gone.has(c)).sort((a, b) => b[1] - a[1])[0][0];
    for (const [them, us] of [[g.first, g.second], [g.second, g.first]]) {
      const top = banBoard(model, them.players, us.players, { date: g.date, league: g.league, n: g.n, excluded: new Set(gone) }, { limit: 1 })[0];
      for (const [name, champion, role] of [['board', top.champion, top.role], ['contested', contested, null]]) {
        const t = tally[name][bucket];
        if (banned.has(champion)) { t.banned++; continue; }
        t.open++;
        if (them.comp.includes(champion)) t.picked++;
        if (role !== null && them.comp[role] === champion) t.onTarget++;
      }
    }
  }
  model.ingest(g);
  for (const c of [...g.first.comp, ...g.second.comp]) gone.add(c);
}
for (const [k, v] of Object.entries(tally)) console.table(Object.fromEntries(Object.entries(v).map(([b, t]) => [`${k} ${b}`, { ...t, pickedIfOpen: +(t.picked / t.open).toFixed(3), bannedRate: +(t.banned / (t.open + t.banned)).toFixed(3) }])));
await writeFile('web/data/ban-check.json', JSON.stringify(tally, null, 1));
