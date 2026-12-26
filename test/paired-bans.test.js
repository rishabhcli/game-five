import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { marginal, observe, paired } from '../scripts/paired-bans.mjs';
import { mostContested } from '../web/engine/decision.js';
const sample = (them = [], us = [], bans = [], contested = 'P', series = '1') => observe({
  series, n:1, them:{comp:them,bans:[]}, us:{comp:us,bans}, board:{champion:'B',role:0}, contested,
});

test('the presence baseline observes the board, breaks ties by history and can run out', () => {
  const model = { presence:{ raw:new Map([['top',90],['first',50],['tie',50]]) } };
  const gone = new Set(['top']);
  assert.equal(mostContested(model,gone),'first');
  gone.add('first'); assert.equal(mostContested(model,gone),'tie');
  gone.add('tie'); assert.equal(mostContested(model,gone),null);
});

test('a ban by either side censors both calls, with separate coverage and single-policy totals', () => {
  const mirror = observe({series:'1',n:2,them:{comp:['P'],bans:['B']},us:{comp:[],bans:[]},board:{champion:'B',role:0},contested:'P'});
  const rows = [mirror, sample(['B'],[],['P']), sample([],[],['P','B']),sample(['Y','B'])];
  const r = paired(rows);
  assert.deepEqual([r.bothBanned,r.boardBannedOnly,r.contestedBannedOnly,r.shared.n],[1,1,1,1]);
  assert.deepEqual(marginal(rows,'board'),{ open:2,picked:2,banned:2,onTarget:1 });
  assert.equal(r.different.boardOnly,1);
});

test('agreed targets do not count as decisions between strategies', () => {
  const r = paired([sample(['B'],[],[],'B'),sample([],[],['B'],'B')]);
  assert.deepEqual([r.agree,r.agreeOpen,r.shared.n,r.shared.both],[2,1,1,1]);
  assert.equal(r.different.n,0);
  for (const key of ['gap','netGap','ci95','netCi95']) assert.equal(r.different[key],null);
  assert.throws(()=>sample([],[],[],null),/complete/);
});

test('the four possible opponent outcomes partition the sample; own picks change the net measure', () => {
  const rows = [sample(['B'],['P']),sample(['P']),sample(['B','P']),sample([],['P'])];
  const r = paired(rows).different;
  assert.deepEqual([r.boardOnly,r.contestedOnly,r.both,r.neither],[1,1,1,1]);
  assert.deepEqual([r.gap,r.netGap,r.boardUs,r.contestedUs],[0,0.5,0,2]);
  assert.deepEqual(r.ci95,[0,0]);
  assert.deepEqual(r.netCi95,[0.5,0.5]);
});

test('bootstrap resamples whole series, not independent mirrored perspectives', () => {
  const rows = ['one','two','three'].flatMap(id=>[sample(['B'],['P'],[],'P',id),sample(['P'],['B'],[],'P',id)]);
  const r = paired(rows).different;
  assert.equal(r.series,3); assert.equal(r.n,6);
  assert.deepEqual(r.ci95,[0,0]); assert.deepEqual(r.netCi95,[0,0]);
  const varied = paired([rows[0],rows[3]]);
  assert.deepEqual(varied.different.ci95,[-1,1]);
  assert.deepEqual(varied,paired([rows[0],rows[3]]));
});

test('published ban totals reconcile to the forecast cohort and to every depth', () => {
  const load = file=>JSON.parse(readFileSync(new URL(`../web/data/${file}.json`,import.meta.url)));
  const test = load('backtest'), report = load('ban-check');
  assert.deepEqual(report.window,test.window);
  assert.equal(report.paired.views*5,test.results['Game Five'].all.n);
  assert.equal(report.paired.series,test.vsRole[0].series);
  for (const [depth,t] of Object.entries(report.byDepth)) {
    assert.equal(t.shared.n+t.bothBanned+t.boardBannedOnly+t.contestedBannedOnly,t.views);
    assert.equal(t.shared.n-t.agreeOpen,t.different.n);
    assert.equal(report.board[depth].open,t.shared.n+t.contestedBannedOnly);
    assert.equal(report.contested[depth].open,t.shared.n+t.boardBannedOnly);
  }
  const add = f => Object.values(report.byDepth).reduce((s,t)=>s+f(t),0);
  for (const k of ['views','agree','agreeOpen','bothBanned','boardBannedOnly','contestedBannedOnly']) assert.equal(add(t=>t[k]),report.paired[k]);
  for (const sub of ['shared','different']) for (const k of ['n','boardOnly','contestedOnly','both','neither','boardUs','contestedUs']) {
    assert.equal(add(t=>t[sub][k]),report.paired[sub][k]);
  }
});

import { validateStudy } from '../web/ban-study.js';
test('the optional panel rejects old, partial or internally inconsistent reports', () => {
  const r = JSON.parse(readFileSync(new URL('../web/data/ban-check.json',import.meta.url)));
  const day = r.window[1];
  assert.equal(validateStudy(r,day),true);
  assert.equal(validateStudy(r,'2001-01-01'),false);
  assert.equal(validateStudy({window:r.window},day),false);
  r.byDepth['game 1'].different.boardOnly++;
  assert.equal(validateStudy(r,day),false);
});
