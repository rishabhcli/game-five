import { readFile, rename, unlink, writeFile } from 'node:fs/promises';

export function checkRows(rows, previous = []) {
  if (!rows.length) throw Error('Empty draft download');
  const ids = new Set();
  for (const row of rows) {
    if (!row.GameId || !row.MatchId || !row.Date || ids.has(row.GameId)) throw Error('Missing or duplicate game ID or date');
    ids.add(row.GameId);
  }
  const missing = previous.filter(row => !ids.has(row.GameId));
  if (missing.length) throw Error(`${missing.length} previous games missing. Review the source before replacing history.`);
}

export async function replaceJSON(file, data, validate) {
  let previous;
  try { previous = JSON.parse(await readFile(file,'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  validate(data, previous);
  const tmp = `${file}.${process.pid}.part`;
  try {
    await writeFile(tmp, JSON.stringify(data), {flag:'wx'});
    await rename(tmp,file);
  } finally { await unlink(tmp).catch(()=>{}); }
}

export function checkPacked(next, prior) {
  if (!next.games.length || !next.dict.length) throw Error('No complete games');
  if (prior && (next.games.length < prior.games.length || next.games.at(-1)[2] < prior.games.at(-1)[2])) throw Error('Incomplete draft history');
  for (const [i,game] of next.games.entries()) {
    if (i && game[2] < next.games[i-1][2]) throw Error('Game out of order');
    const played = new Set();
    for (const [team, players, comp, bans, picks] of game.slice(9)) {
      if (!next.dict[team] || players.some(p=>!next.dict[p]) || [players,comp,bans,picks].some(a=>a.length!==5)) throw Error('Incomplete team');
      if (picks.some(p=>!comp.includes(p)||!next.dict[p])) throw Error('Pick outside lineup');
      for (const pick of picks) played.add(pick);
    }
    if (played.size!==10) throw Error('Duplicate pick');
  }
}
