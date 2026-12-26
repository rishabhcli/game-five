// Pulls professional drafts from the Leaguepedia Cargo API into data/raw/.
// Leaguepedia content is CC BY-SA 3.0: https://lol.fandom.com/wiki/Help:Leaguepedia_API
// Usage: node scripts/fetch-drafts.mjs [sinceDate]
import { checkRows, replaceJSON } from './guard.mjs';
import { mkdir } from 'node:fs/promises';

const API = 'https://lol.fandom.com/api.php';
const UA = 'GameFive/0.1 (fearless draft research; https://github.com/rishabhcli/game-five)';
const since = process.argv[2] ?? '2025-01-01';
if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) throw Error('Use YYYY-MM-DD');
const PAGE = 500;
const PAUSE_MS = 5500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const span = (prefix) => [1, 2, 3, 4, 5].map((i) => `PB.${prefix}${i}`);
const fields = [
  'SG.GameId', 'SG.MatchId', 'SG.Tournament', 'T.League', 'T.Region', 'SG.DateTime_UTC=Date', 'SG.Patch',
  'SG.N_GameInMatch=GameNo', 'SG.Team1', 'SG.Team2', 'SG.Winner', 'SG.Team1Players', 'SG.Team2Players',
  'SG.Team1Picks', 'SG.Team2Picks',
  ...span('Team1Ban'), ...span('Team2Ban'), ...span('Team1Pick'), ...span('Team2Pick'),
  ...span('Team1Role'), ...span('Team2Role'),
];

async function page(offset) {
  const params = new URLSearchParams({
    action: 'cargoquery', format: 'json', limit: String(PAGE), offset: String(offset),
    tables: 'ScoreboardGames=SG,PicksAndBansS7=PB,Tournaments=T',
    join_on: 'SG.GameId=PB.GameId,SG.OverviewPage=T.OverviewPage',
    fields: fields.join(','),
    where: `SG.DateTime_UTC >= '${since}' AND T.TournamentLevel='Primary'`,
    order_by: 'SG.DateTime_UTC ASC, SG.GameId ASC',
  });
  for (let attempt = 1; attempt <= 8; attempt++) {
    const res = await fetch(`${API}?${params}`, { headers: { 'User-Agent': UA }, signal:AbortSignal.timeout(30000) });
    const body = await res.json().catch(() => ({}));
    if (body.cargoquery) return body.cargoquery.map((row) => row.title);
    console.error(`offset ${offset} attempt ${attempt}: ${body.error?.code ?? res.status}`);
    await sleep(attempt * 15000);
  }
  throw new Error(`gave up at offset ${offset}`);
}

await mkdir('data/raw', { recursive: true });
const rows = [];
for (let offset = 0; ; offset += PAGE) {
  const batch = await page(offset);
  rows.push(...batch);
  console.log(`offset ${offset}: +${batch.length} (${rows.length}) up to ${batch.at(-1)?.Date ?? 'end'}`);
  if (batch.length < PAGE) break;
  await sleep(PAUSE_MS);
}
const out = since === '2025-01-01' ? 'data/raw/drafts.json' : 'data/raw/drafts-'+since+'.json';
await replaceJSON(out,rows,checkRows);
console.log(`done: ${rows.length} games since ${since}`);
