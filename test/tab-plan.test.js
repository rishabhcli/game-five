import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyGame, SEQUENCE, sideOf, nextSlot } from '../web/engine/board.js';
import { started, packPlan, restorePlan, saveTab, loadTab } from '../web/engine/tab-plan.js';
const teams=['North','South'];
const champions=new Set(Array.from({length:110},(_,i)=>'C'+i));
const base=()=>({mode:'plan',us:'North',them:'South',bestOf:5,game:0,view:'us',plan:[emptyGame(true)],step:0,pair:null,compare:null});
const round=(n,k=20,winner=null)=>{
  const g=emptyGame(n%2===0);g.winner=winner;
  SEQUENCE.slice(0,k).forEach((a,i)=>g[sideOf(g,a.team)][a.kind][a.slot]=a.kind==='bans' && i%2 ? '' : 'C'+(20*n+i));
  return g;
};
const restore=s=>restorePlan(s,teams,champions);
const parse=o=>restore(JSON.stringify(o));
const packed=s=>JSON.parse(packPlan(s));

test('round trip every action, including skipped bans, first pick order, result and prior-game review',()=>{
  assert.equal(started(base()),false);
  for (let n=0;n<5;n++) for (let k=0;k<=20;k++) {
    const s={...base(),game:n,plan:Array.from({length:n},(_,i)=>round(i,20,i%2?'us':'them')).concat(round(n,k))};
    const saved=restore(packPlan(s));
    assert.deepEqual(saved,s);
    assert.equal(nextSlot(saved.plan[n])?.index,k===20 ? undefined : k);
    if (n===4 && k===20) {s.plan[n].winner='us';s.game=1;assert.deepEqual(restore(packPlan(s)),s);}
  }
});

test('a ban is reusable next game, a prior pick is not; current choices cannot repeat',()=>{
  const o=packed({...base(),plan:[round(0,20,'us'),round(1,4)]});
  const actions=o.rounds[1].actions;
  actions[0]='C0'; assert.ok(parse(o)); actions[2]='C0';assert.equal(parse(o),null);
  actions[2]='C6';assert.equal(parse(o),null);actions[2]='unknown';assert.equal(parse(o),null);
});

test('reject extra games after a sweep, a partial result, a skipped pick or an invalid cursor',()=>{
  const s={...base(),bestOf:3,plan:[round(0,20,'them'),round(1,20,'them')]};
  assert.ok(restore(packPlan(s)));
  for (const change of [x=>x.rounds.push(packed(base()).rounds[0]),x=>x.rounds[1].actions.pop(),x=>x.rounds[1].actions[7]='',x=>x.rounds[0].winner=null,x=>x.game=2,x=>x.game=-1,x=>x.bestOf=7,x=>x.us=x.them,x=>x.them='missing',x=>x.rounds[1].winner='us',x=>x.rounds[1].first='false']) {
    const o=packed(s);change(o);assert.equal(parse(o),null);
  }
});

test('storage disabled, old versions, bad JSON and incomplete fields are recoverable',()=>{
  for (const s of ['','{','null','{}','[]','{"v":1}','x'.repeat(17000)]) assert.equal(restore(s),null);
  const denied=()=>{throw new Error('unavailable');};
  assert.equal(saveTab(base(),denied),false);assert.equal(loadTab(teams,champions,denied),null);
  const s={...base(),pair:['C4','C5'],compare:'C26',secretText:'not serialized'};
  const text=packPlan(s);assert.equal(text.includes('not serialized'),false);
  assert.deepEqual(restore(text).pair,s.pair);assert.equal(restore(text).compare,'C26');
});
