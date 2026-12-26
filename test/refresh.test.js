import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkRows, checkPacked, replaceJSON } from '../scripts/guard.mjs';

test('a partial download, double page or missing prior match leaves the old file intact', async t => {
  const folder = await mkdtemp(join(tmpdir(),'gamefive-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const path = join(folder,'raw.json');
  const row = {GameId:'A',MatchId:'a',Date:'2026-01-01'};
  await replaceJSON(path,[row],checkRows);
  for (const bad of [[], [row,row], [{...row,GameId:'B'}]]) await assert.rejects(replaceJSON(path,bad,checkRows));
  assert.deepEqual(JSON.parse(await readFile(path,'utf8')),[row]);
});

test('every packed draft has ten unique picks on the indicated teams and is date ordered', async () => {
  const data=JSON.parse(await readFile(new URL('../web/data/games.json',import.meta.url),'utf8'));
  checkPacked(data);
  assert.throws(()=>checkPacked({...data,games:data.games.slice(1)},data));
  data.games[0][9][4][0] = data.games[0][9][4][1];
  assert.throws(()=>checkPacked(data),/Duplicate pick/);
});
