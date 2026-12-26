// Read-only regression check. Reconstruct the legal menu and recent records from
// earlier matches independently of the UI. Do not refresh the published results.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unpack, dayNumber } from '../web/engine/dataset.js';
import { PoolModel } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/opening.js';
import { evaluateBans } from '../web/engine/planner.js';
import { previousBans, banGroups, outsideReason, mostContested } from '../web/engine/decision.js';
import { fromHistory } from '../web/engine/board.js';
import { seriesIndex } from '../web/engine/series.js';
import { walk } from './walk.mjs';
import { observe, paired } from './paired-bans.mjs';

const data = async name => JSON.parse(await readFile(new URL(`../web/data/${name}.json`,import.meta.url)));
const games = unpack(await data('games'));
const published = await data('ban-check');
const model = new PoolModel(WEIGHTS);
const {records} = seriesIndex(games);
const names = new Set(), histories = new Map(), observations = [];
const stats = { series: records.size, views:0, menuChoices:0, offListRepeats:0, recordLinks:0 };
let cursor=0;
const key = (player,role,champion) => JSON.stringify([player,role,champion]);
walk(games,model,'2027-01-01',(g,gone)=>{
  if (!records.has(g.series)) return;
  while (cursor < games.length && games[cursor].date < g.date) {
    const prior = games[cursor++];
    for (const side of [prior.first,prior.second]) side.comp.forEach((name,role)=>{
      names.add(name);
      const k=key(side.players[role],role,name);
      if (!histories.has(k)) histories.set(k,[]);
      histories.get(k).push({date:prior.date,won:prior.winner===side.team});
    });
  }
  const expected = [...names].filter(c=>!gone.has(c)).sort();
  const ctx = {date:g.date,league:g.league,patch:g.patch,n:g.n,excluded:gone};
  const contested = mostContested(model,gone);
  for (const [them,us] of [[g.first,g.second],[g.second,g.first]]) {
    const analysis = evaluateBans(model,them.players,us.players,ctx,{limit:8});
    const earlier = records.get(g.series).slice(0,g.n-1).map(x=>fromHistory(x,us.team));
    const previous = previousBans(earlier,g.n-1);
    const options = banGroups(analysis,previous).flatMap(([,list])=>list);
    assert.deepEqual([...options].sort(),expected);
    const ranked = new Set(analysis.board.map(b=>b.champion));
    for (const c of options) {
      const b = analysis.inspect(c);
      assert.ok(b && Number.isFinite(b.cost) && b.cost === b.theirDrop-b.ourDrop);
      assert.ok(b.chance>=0 && b.chance<=1 && b.ourChance>=0 && b.ourChance<=1);
      assert.equal(Boolean(outsideReason(analysis,b)),!ranked.has(c));
      if (previous.has(c) && !ranked.has(c)) stats.offListRepeats++;
      stats.menuChoices++;
    }
    for (const b of analysis.board) {
      const list = histories.get(key(b.player,b.role,b.champion)) ?? [];
      const rows = list.filter(r=>dayNumber(r.date)>=dayNumber(g.date)-365);
      assert.deepEqual(b.record,{games:rows.length,wins:rows.filter(r=>r.won).length});
      const linked = model.appearances(b.player,b.role,b.champion,365,g.date);
      assert.deepEqual(linked.map(({date,won})=>({date,won})),rows);
      stats.recordLinks++;
    }
    observations.push(observe({series:g.series,n:g.n,them,us,board:analysis.board[0],contested}));
    stats.views++;
  }
});
assert.equal(stats.views,published.paired.views);
assert.deepEqual(paired(observations),published.paired);
console.log(stats);
console.log('Legal menus, both costs, linked evidence and paired results match.');
