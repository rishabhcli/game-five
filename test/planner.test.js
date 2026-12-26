import assert from 'node:assert/strict';
import test from 'node:test';
import { draftBrief } from '../web/engine/brief.js';
import { draftShifts, banBoard, seriesForecast } from '../web/engine/planner.js';
import { PoolModel } from '../web/engine/pool-model.js';
import { WEIGHTS } from '../web/engine/weights.js';

const BLUE_PLAYERS = ['Alice', 'BlueJungle', 'BlueMid', 'BlueBot', 'BlueSupport'];
const RED_PLAYERS = ['RedTop', 'RedJungle', 'RedMid', 'RedBot', 'RedSupport'];
const BLUE_COMP_1 = ['Aatrox', 'Lee Sin', 'Ahri', 'Jinx', 'Leona'];
const BLUE_COMP_2 = ['Camille', 'Sejuani', 'Syndra', 'Ezreal', 'Rell'];
const RED_COMP_1 = ['Gwen', 'Vi', 'Orianna', 'Aphelios', 'Nautilus'];
const RED_COMP_2 = ['Gnar', 'Jarvan IV', 'Azir', 'Kai\'Sa', 'Thresh'];

function makeGame(date, n, {
  firstTeam = 'Blue',
  secondTeam = 'Red',
  firstPlayers = BLUE_PLAYERS,
  secondPlayers = RED_PLAYERS,
  firstComp = BLUE_COMP_1,
  secondComp = RED_COMP_1,
  firstBans = [],
  secondBans = [],
  winner = firstTeam,
  fearless = true,
} = {}) {
  const side = (team, players, comp, bans) => ({
    team, players: [...players], comp: [...comp], bans: [...bans], picks: [...comp],
  });
  return {
    series: `series-${date}-${n}`, n, date, league: 'League', event: 'Event', patch: '15.1',
    blue: 'Blue', winner, fearless,
    first: side(firstTeam, firstPlayers, firstComp, firstBans),
    second: side(secondTeam, secondPlayers, secondComp, secondBans),
  };
}

function trainedModel() {
  const model = new PoolModel(WEIGHTS);
  model.ingest(makeGame('2025-01-01', 1, { firstComp: BLUE_COMP_1, secondComp: RED_COMP_1 }));
  model.ingest(makeGame('2025-01-02', 2, {
    firstComp: BLUE_COMP_2,
    secondComp: RED_COMP_2,
    winner: 'Red',
  }));
  return model;
}

test('record handles an empty model and anchors its window to the supplied asOf date', () => {
  const empty = new PoolModel(WEIGHTS);
  assert.deepEqual(empty.record('Alice', 0), { games: 0, wins: 0 });

  const model = new PoolModel(WEIGHTS);
  model.ingest(makeGame('2025-01-01', 1, { winner: 'Red' }));
  model.ingest(makeGame('2025-01-20', 2));
  model.ingest(makeGame('2025-01-25', 3));

  assert.deepEqual(model.record('Alice', 0, null, 30, '2025-02-15'), { games: 2, wins: 2 });
});

test('seriesForecast reports unknown pools, decreasing open share, and legal repeatable picks', () => {
  const model = trainedModel();
  const theirs = [BLUE_PLAYERS[0], 'NewTop', 'NewJungle', 'NewBot', 'NewSupport'];
  const ours = [...RED_PLAYERS];
  const context = {
    date: '2025-01-03', league: 'League', from: 1, bestOf: 3,
    used: new Set(['Aatrox']), bans: ['Gwen'],
  };
  const options = { runs: 40, seed: 17 };
  const forecast = seriesForecast(model, theirs, ours, context, options);
  const repeated = seriesForecast(model, theirs, ours, context, options);

  assert.deepEqual(repeated, forecast);

  const known = forecast.find(({ player }) => player === 'Alice');
  assert.ok(known.games.every(({ left }) => left >= 0 && left <= 1));
  for (let i = 1; i < known.games.length; i++) {
    assert.ok(known.games[i].left <= known.games[i - 1].left);
  }
  assert.equal(forecast.find(({ player }) => player === 'NewTop').games[0].left, null);

  const forbidden = new Set([...context.used, ...context.bans]);
  for (const player of forecast) {
    for (const { champion } of player.games[0].picks) {
      assert.ok(!forbidden.has(champion), `${champion} was already used or banned`);
    }
  }
});

test('draftBrief identifies a player with a null open share as having no games on record', () => {
  const brief = draftBrief({
    us: 'Us', them: 'Them', n: 1, bestOf: 3, date: '2025-01-03', used: new Map(),
    forecast: [{ player: 'NewTop', role: 0, games: [{ n: 1, left: null, picks: [] }] }],
    likely: [{ player: 'NewTop', role: 0, dist: [{ champion: 'Aatrox', p: 1 }] }],
    bans: [],
  });

  assert.match(brief, /no games on record/);
});

test('banBoard ignores locked players and excluded champions and scales comfort costs linearly', () => {
  const model = trainedModel();
  const context = { date: '2025-01-03', league: 'League', excluded: new Set(['Lee Sin']) };
  const lockedThem = [true, false, false, false, false];
  const single = banBoard(model, BLUE_PLAYERS, RED_PLAYERS, context, { lockedThem, comfort: 0.2 });
  const doubled = banBoard(model, BLUE_PLAYERS, RED_PLAYERS, context, { lockedThem, comfort: 0.4 });

  assert.ok(single.length > 0);
  assert.ok(single.every(({ player }) => player !== 'Alice'));
  assert.ok(single.every(({ champion }) => champion !== 'Lee Sin'));
  assert.deepEqual(doubled.map(({ champion }) => champion), single.map(({ champion }) => champion));
  for (let i = 0; i < single.length; i++) {
    assert.equal(single[i].cost, single[i].theirDrop - single[i].ourDrop);
    assert.ok(Math.abs(doubled[i].cost - 2 * single[i].cost) < 1e-12);
  }
});

test('draftShifts counts only fearless games for the team in the half-open date range', () => {
  const games = [
    makeGame('2025-01-01', 1, { firstComp: ['BeforeA', 'BeforeB', 'BeforeC', 'BeforeD', 'BeforeE'] }),
    makeGame('2025-01-02', 1, {
      firstComp: ['StartA', 'StartB', 'StartC', 'StartD', 'StartE'], winner: 'Blue',
    }),
    makeGame('2025-01-03', 1, {
      firstComp: ['NonFearlessA', 'NonFearlessB', 'NonFearlessC', 'NonFearlessD', 'NonFearlessE'],
      fearless: false,
    }),
    makeGame('2025-01-04', 1, {
      firstTeam: 'Red', secondTeam: 'Blue',
      firstComp: ['OtherA', 'OtherB', 'OtherC', 'OtherD', 'OtherE'],
      secondComp: ['EndA', 'EndB', 'EndC', 'EndD', 'EndE'], winner: 'Red',
    }),
    makeGame('2025-01-05', 1, { firstComp: ['UntilA', 'UntilB', 'UntilC', 'UntilD', 'UntilE'] }),
    makeGame('2025-01-03', 1, {
      firstTeam: 'Other', secondTeam: 'Teams',
      firstComp: ['DifferentA', 'DifferentB', 'DifferentC', 'DifferentD', 'DifferentE'],
    }),
  ];

  const shifts = draftShifts(games, 'Blue', { since: '2025-01-02', until: '2025-01-05' });
  assert.deepEqual(shifts.map(({ label, games: count, wins }) => ({ label, games: count, wins })), [
    { label: 'Game 1', games: 2, wins: 1 },
    { label: 'Game 2', games: 0, wins: 0 },
    { label: 'Games 3-5', games: 0, wins: 0 },
  ]);
  assert.equal(shifts[0].unique, 10);
});
test('a current lock is certain and gone for every later draw, including our picks', () => {
  const model = trainedModel();
  const result = seriesForecast(model,BLUE_PLAYERS,RED_PLAYERS,{
    from:1,bestOf:3,date:'2025-01-03',league:'League',used:[],
    locks:[['Aatrox'],['Gwen']],
  },{runs:20});
  assert.deepEqual(result[0].games[0].picks,[{champion:'Aatrox',p:1}]);
  for (const p of result) for (const g of p.games.slice(1)) {
    assert.ok(g.picks.every(x => !['Aatrox','Gwen'].includes(x.champion)));
  }
});

test('constant-space comfort calculation agrees with explicit redistribution', async () => {
  const {comfortDrop} = await import('../web/engine/planner.js');
  const dist = [{champion:'A',p:.6,own:4},{champion:'B',p:.3,own:2},{champion:'C',p:.1,own:0}];
  const avg = rows => rows.reduce((s,d)=>s+d.p*Math.log1p(d.own),0);
  for (const cut of dist) {
    const rescaled = dist.filter(d=>d!==cut).map(d=>({...d,p:d.p/(1-cut.p)}));
    assert.ok(Math.abs(comfortDrop(dist,cut.champion)-(avg(dist)-avg(rescaled))) < 1e-12);
  }
  assert.equal(comfortDrop(dist,'unseen'),0);
  assert.equal(comfortDrop([{champion:'A',p:1,own:2}],'A'),Math.log1p(2));
});

test('inspection reuses the same scores, omits locked roles, and never adds a choice to the shortlist', async () => {
  const {evaluateBans} = await import('../web/engine/planner.js');
  const model=trainedModel();
  const ctx={date:'2025-01-03',league:'League',n:1,excluded:new Set(['Gwen'])};
  const {board,inspect,options}=evaluateBans(model,BLUE_PLAYERS,RED_PLAYERS,ctx,{limit:1,lockedThem:['Aatrox'],lockedUs:[null,'Vi']});
  const initial=structuredClone(board);
  assert.equal(inspect('Gwen'),null); assert.equal(inspect('unknown'),null);
  assert.equal(options().includes('Gwen'),false);
  assert.equal(inspect('Aatrox').target,null);
  assert.equal(inspect('Vi').own,null);
  for (const name of options()) {
    const b=inspect(name); assert.ok(b.own || b.target);
    assert.ok(b.own?.role!==1 && b.target?.role!==0);
    assert.equal(b.cost,b.theirDrop-b.ourDrop);
  }
  const {target,own,...rest}=inspect(board[0].champion);
  assert.deepEqual(rest,board[0]); assert.deepEqual(board,initial);
});

test('legal bans stay inspectable even when both matching roles are locked', async () => {
  const {evaluateBans,openChampions}=await import('../web/engine/planner.js');
  const model=trainedModel();
  const ctx={date:'2025-01-03',league:'League',n:1,excluded:new Set(['Gwen'])};
  const analysis=evaluateBans(model,BLUE_PLAYERS,RED_PLAYERS,ctx,{lockedThem:['Camille'],lockedUs:['Gnar']});
  assert.deepEqual(analysis.options(),openChampions(model,ctx.excluded));
  assert.equal(analysis.inspect('Gwen'),null);
  const unused=analysis.inspect('Aatrox');
  assert.equal(unused.target,null); assert.equal(unused.own,null);
  assert.equal(unused.chance,0); assert.equal(unused.ourChance,0); assert.equal(unused.cost,0);
  assert.equal(analysis.inspect('unknown'),null);
});

test('evidence and counts include the first eligible day, exclude later drafts and keep older games separate', () => {
  const model = new PoolModel(WEIGHTS);
  for (const date of ['2025-10-14 23:59','2025-10-15 00:01','2026-10-15 10:03','2026-10-15 12:04','2026-10-16 08:00']) {
    model.ingest(makeGame(date,1,{winner:date.startsWith('2025')?'Red':'Blue'}));
  }
  const at='2026-10-15 11:00';
  assert.deepEqual(model.appearances('Alice',0,'Aatrox',365,at).map(g=>g.date),['2025-10-15 00:01','2026-10-15 10:03']);
  assert.deepEqual(model.record('Alice',0,'Aatrox',365,at),{games:2,wins:1});
  assert.equal(model.appearances('Alice',0,'Aatrox',Infinity,at).length,3);
  assert.equal(model.appearances('Alice',0,'Aatrox',365,'2026-10-15').length,3);
  assert.equal(model.appearances('Alice',0,'Aatrox',365,at).length,2);
  assert.equal(model.appearances('Alice',1,'Aatrox',365,at).length,0);
});
