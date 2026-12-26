import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { previousBans, banGroups, outsideReason, points } from '../web/engine/decision.js';
import { unpack } from '../web/engine/dataset.js';
import { evaluateBans } from '../web/engine/planner.js';
import { PoolModel } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/opening.js';
import { fromHistory, usedBefore } from '../web/engine/board.js';

test('only completed games and our own bans count, with no duplicate options or passed slots', () => {
  const board=[['A',null,'B','A'],['B','','Gone'],['Future']].map(bans=>({us:{bans},them:{bans:['Other']}}));
  const counts=previousBans(board,2);
  assert.deepEqual([...counts],[['A',1],['B',2],['Gone',1]]);
  const groups=banGroups({options:()=>['A','B','C','D'],board:[{champion:'C'}]},counts);
  assert.deepEqual(groups,[['Shortlist',['C']],['Our earlier bans',['B','A']],['Other open champions',['D']]]);
  assert.equal(previousBans(board,0).size,0);
});

test('Cloud9 can test its four earlier Seraphine bans without changing the opening model', () => {
  const games=unpack(JSON.parse(readFileSync(new URL('../web/data/games.json',import.meta.url))));
  const rounds=games.filter(g=>g.date.startsWith('2026-10-15') && [g.first.team,g.second.team].includes('Cloud9'));
  const g=rounds[4], model=new PoolModel(WEIGHTS);
  for (const row of games) if (row.date<g.date) model.ingest(row);
  model.lastPatch=g.patch;
  const us=[g.first,g.second].find(s=>s.team==='Cloud9');
  const them=[g.first,g.second].find(s=>s.team==='Karmine Corp');
  const board=rounds.map((x,i)=>fromHistory(x,us.team,i===4?0:20));
  const excluded=new Set(usedBefore(board,4).keys());
  const ctx={date:g.date,league:g.league,n:5,excluded};
  const a=evaluateBans(model,them.players,us.players,ctx,{limit:8});
  const before=structuredClone(a.board);
  const counts=previousBans(board,4), groups=banGroups(a,counts);
  assert.equal(counts.get('Seraphine'),4);
  assert.equal(groups[1][1][0],'Seraphine');
  assert.equal(a.board.length,8);
  assert.equal(a.board.some(b=>b.champion==='Seraphine'),false);
  const legal=groups.flatMap(([,list])=>list);
  assert.equal(legal.length,127); assert.deepEqual([...legal].sort(),a.options());
  for(const c of legal) {
    assert.ok(!excluded.has(c));
    const b=a.inspect(c); assert.equal(b.cost,b.theirDrop-b.ourDrop);
    assert.equal(Boolean(outsideReason(a,b)),!a.board.some(r=>r.champion===c));
  }
  const ser=a.inspect('Seraphine');
  assert.equal(ser.player,'Busio'); assert.equal(Math.round(ser.target.p*100),22);
  assert.equal(Math.round(ser.chance*100),23); assert.equal(Math.round(ser.ourChance*100),23);
  assert.deepEqual([ser.theirDrop,ser.ourDrop,ser.cost].map(points),['0.16','0.17','-0.01']);
  assert.match(outsideReason(a,ser),/Below the top 8: -0.01 net vs 0.05 for Zeri/);
  assert.deepEqual(a.board,before);
});
