// Turns raw Leaguepedia rows into web/data/games.json, a compact draft log the app and the backtest share.
import { checkPacked, replaceJSON } from './guard.mjs';
import { readFile, stat, mkdir } from 'node:fs/promises';

const raw = JSON.parse(await readFile('data/raw/drafts.json', 'utf8'));
const five = [1, 2, 3, 4, 5];
const list = (s) => (s ?? '').split(',').map((x) => x.trim());
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const NO_BAN = new Set(['', 'None', 'Loss of Ban', 'Missing Data']);

const dropped = {};
const drop = (why) => { dropped[why] = (dropped[why] ?? 0) + 1; };
const games = [];
const seen = new Set();

for (const row of raw) {
  if (seen.has(row.GameId)) { drop('duplicate'); continue; }
  seen.add(row.GameId);
  const blue = { team: row.Team1, players: list(row.Team1Players), comp: list(row.Team1Picks) };
  const red = { team: row.Team2, players: list(row.Team2Players), comp: list(row.Team2Picks) };
  const draft = [1, 2].map((t) => ({
    bans: five.map((i) => row[`Team${t}Ban${i}`] ?? '').map((b) => (NO_BAN.has(b) ? null : b)),
    picks: five.map((i) => row[`Team${t}Pick${i}`] ?? ''),
  }));
  if (blue.comp.length !== 5 || red.comp.length !== 5 || blue.players.length !== 5 || red.players.length !== 5) { drop('incomplete lineup'); continue; }
  if (draft.some((d) => d.picks.some((p) => !p))) { drop('no pick order'); continue; }
  // Since 2026 side and pick order are chosen separately, so Leaguepedia lists the first-pick team first.
  const blueFirst = sameSet(blue.comp, draft[0].picks);
  if (!blueFirst && !sameSet(red.comp, draft[0].picks)) { drop('pick order does not match lineup'); continue; }
  const [first, second] = blueFirst ? [blue, red] : [red, blue];
  const winner = row.Winner === '1' ? blue.team : row.Winner === '2' ? red.team : null;
  if (!winner) { drop('no result'); continue; }
  games.push({
    id: row.GameId, series: row.MatchId, n: Number(row.GameNo), date: row.Date.slice(0, 16),
    league: row.League, event: row.Tournament, patch: row.Patch, blue: blue.team, winner,
    first: { ...first, ...draft[0] }, second: { ...second, ...draft[1] },
  });
}

// A series counts as fearless when no champion is picked twice in it.
const bySeries = Map.groupBy(games, (g) => g.series);
let fearless = 0;
let repeats = 0;
for (const series of bySeries.values()) {
  series.sort((a, b) => a.n - b.n);
  const used = new Set();
  let clean = true;
  for (const g of series) for (const c of [...g.first.comp, ...g.second.comp]) { if (used.has(c)) clean = false; used.add(c); }
  for (const g of series) g.fearless = clean;
  if (series.length > 1) clean ? fearless++ : repeats++;
}
games.sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n);

// Intern strings: the browser downloads this file.
const dict = [];
const index = new Map();
const key = (s) => { if (s == null) return -1; if (!index.has(s)) { index.set(s, dict.length); dict.push(s); } return index.get(s); };
const side = (t) => [key(t.team), t.players.map(key), t.comp.map(key), t.bans.map(key), t.picks.map(key)];
const packed = games.map((g) => [key(g.series), g.n, g.date, key(g.league), key(g.event), key(g.patch), key(g.blue), key(g.winner), g.fearless ? 1 : 0, side(g.first), side(g.second)]);
await mkdir('web/data', { recursive: true });
const fetched = (await stat('data/raw/drafts.json')).mtime.toISOString().slice(0,10);
await replaceJSON('web/data/games.json', { source: 'Leaguepedia (lol.fandom.com), CC BY-SA 3.0', fetched, dict, games: packed }, checkPacked);
console.log({ raw: raw.length, kept: games.length, dropped, multiGameSeries: { fearless, repeats }, from: games[0].date, to: games.at(-1).date });
