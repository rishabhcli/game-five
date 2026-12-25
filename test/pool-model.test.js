import assert from 'node:assert/strict';
import test from 'node:test';
import { dayNumber, ROLES, shortName, unpack } from '../web/engine/dataset.js';
import { PoolModel } from '../web/engine/pool-model.js';

const BLUE_PLAYERS = ['Alice', 'BlueJungle', 'BlueMid', 'BlueBot', 'BlueSupport'];
const RED_PLAYERS = ['RedTop', 'RedJungle', 'RedMid', 'RedBot', 'RedSupport'];

function makeGame(date, n, {
  blueTop = `BlueTop${n}`,
  redTop = `RedTop${n}`,
  winner = 'Blue',
  bluePlayers = BLUE_PLAYERS,
  redPlayers = RED_PLAYERS,
  blueOther = ROLES.slice(1).map((_, role) => `Blue${role + 1}`),
  redOther = ROLES.slice(1).map((_, role) => `Red${role + 1}`),
} = {}) {
  const side = (team, players, top, other) => ({
    team,
    players: [...players],
    comp: [top, ...other],
    bans: [],
    picks: [top, ...other],
  });
  return {
    series: `series-${n}`,
    n,
    date,
    league: 'League',
    event: 'Event',
    patch: '15.1',
    blue: 'Blue',
    winner,
    fearless: false,
    first: side('Blue', bluePlayers, blueTop, blueOther),
    second: side('Red', redPlayers, redTop, redOther),
  };
}

function assertClose(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to be within ${tolerance} of ${expected}`);
}

test('unpack expands a two-game packed fixture and converts missing bans to null', () => {
  const packed = {
    dict: [
      'series-1', 'LCK', 'Spring', '15.1', 'Blue', 'BlueTop', 'BlueJungle', 'BlueMid', 'BlueBot', 'BlueSupport',
      'Red', 'RedTop', 'RedJungle', 'RedMid', 'RedBot', 'RedSupport', 'Aatrox', 'LeeSin', 'Ahri', 'Jinx', 'Leona',
      'Gwen', 'Vi', 'Orianna', 'Aphelios', 'Nautilus', 'series-2', 'LEC', 'Winter', '15.2', 'Green', 'Orange',
      'GreenTop', 'GreenJungle', 'GreenMid', 'GreenBot', 'GreenSupport', 'OrangeTop', 'OrangeJungle', 'OrangeMid',
      'OrangeBot', 'OrangeSupport', 'Camille', 'Sejuani', 'Syndra', 'Zeri', 'Rell', '2025-02-01', '2025-02-02',
    ],
    games: [
      [0, 1, '2025-01-31', 1, 2, 3, 4, 4, 1, [
        4, [5, 6, 7, 8, 9], [16, 17, 18, 19, 20], [21, -1], [16, 17, 18, 19, 20],
      ], [
        10, [11, 12, 13, 14, 15], [21, 22, 23, 24, 25], [22, 23], [21, 22, 23, 24, 25],
      ]],
      [26, 2, '2025-02-01', 27, 28, 29, 30, 30, 0, [
        30, [32, 33, 34, 35, 36], [42, 43, 44, 45, 46], [-1], [42, 43, 44, 45, 46],
      ], [
        31, [37, 38, 39, 40, 41], [16, 17, 18, 19, 20], [21], [16, 17, 18, 19, 20],
      ]],
    ],
  };

  const games = unpack(packed);
  assert.equal(games.length, 2);
  assert.deepEqual(games[0], {
    series: 'series-1', n: 1, date: '2025-01-31', league: 'LCK', event: 'Spring', patch: '15.1', blue: 'Blue',
    winner: 'Blue', fearless: true,
    first: {
      team: 'Blue', players: ['BlueTop', 'BlueJungle', 'BlueMid', 'BlueBot', 'BlueSupport'],
      comp: ['Aatrox', 'LeeSin', 'Ahri', 'Jinx', 'Leona'], bans: ['Gwen', null],
      picks: ['Aatrox', 'LeeSin', 'Ahri', 'Jinx', 'Leona'],
    },
    second: {
      team: 'Red', players: ['RedTop', 'RedJungle', 'RedMid', 'RedBot', 'RedSupport'],
      comp: ['Gwen', 'Vi', 'Orianna', 'Aphelios', 'Nautilus'], bans: ['Vi', 'Orianna'],
      picks: ['Gwen', 'Vi', 'Orianna', 'Aphelios', 'Nautilus'],
    },
  });
  assert.deepEqual(games[1], {
    series: 'series-2', n: 2, date: '2025-02-01', league: 'LEC', event: 'Winter', patch: '15.2', blue: 'Green',
    winner: 'Green', fearless: false,
    first: {
      team: 'Green', players: ['GreenTop', 'GreenJungle', 'GreenMid', 'GreenBot', 'GreenSupport'],
      comp: ['Camille', 'Sejuani', 'Syndra', 'Zeri', 'Rell'], bans: [null],
      picks: ['Camille', 'Sejuani', 'Syndra', 'Zeri', 'Rell'],
    },
    second: {
      team: 'Orange', players: ['OrangeTop', 'OrangeJungle', 'OrangeMid', 'OrangeBot', 'OrangeSupport'],
      comp: ['Aatrox', 'LeeSin', 'Ahri', 'Jinx', 'Leona'], bans: ['Gwen'],
      picks: ['Aatrox', 'LeeSin', 'Ahri', 'Jinx', 'Leona'],
    },
  });
});

test('shortName removes the wiki suffix and dayNumber follows real calendar gaps', () => {
  assert.equal(shortName('Hazel (Costin Pestritu)'), 'Hazel');
  assert.equal(shortName('Hazel'), 'Hazel');
  assert.equal(dayNumber('2025-02-01') - dayNumber('2025-01-31'), 1);
  assert.equal(dayNumber('2025-03-01') - dayNumber('2025-02-28'), 1);
});

test('distribution is normalized, sorted, and excludes unavailable champions', () => {
  const model = new PoolModel([0, 0, 1, 0, 0, 0, 0]);
  model.ingest(makeGame('2025-01-01', 1, { blueTop: 'Aatrox', redTop: 'Gwen' }));
  model.ingest(makeGame('2025-01-02', 2, { blueTop: 'Camille', redTop: 'Gnar' }));

  const distribution = model.distribution('Alice', 0, {
    date: '2025-01-03', league: 'League', excluded: new Set(['Aatrox']),
  });
  assert.ok(distribution.length > 0);
  assertClose(distribution.reduce((sum, item) => sum + item.p, 0), 1);
  for (let i = 1; i < distribution.length; i++) {
    assert.ok(distribution[i - 1].p >= distribution[i].p);
  }
  assert.ok(distribution.every(({ champion }) => champion !== 'Aatrox'));
});

test('recent picks fade by half after 30 days', () => {
  const model = new PoolModel(Array(7).fill(0));
  model.ingest(makeGame('2025-01-01', 1, { blueTop: 'Aatrox' }));
  model.ingest(makeGame('2025-01-31', 2, { blueTop: 'Gwen' }));

  const rows = model.candidates('Alice', 0, { date: '2025-01-31', league: 'League' });
  const oldPick = rows.find(({ champion }) => champion === 'Aatrox');
  const freshPick = rows.find(({ champion }) => champion === 'Gwen');
  assert.ok(freshPick.own > oldPick.own);
  assertClose(oldPick.own, freshPick.own * 0.5);
});

test('shareOn returns null for an unknown player and used champion shares total one', () => {
  const model = new PoolModel(Array(7).fill(0));
  model.ingest(makeGame('2025-01-01', 1, { blueTop: 'Aatrox' }));
  model.ingest(makeGame('2025-01-02', 2, { blueTop: 'Gwen' }));

  assert.equal(model.shareOn('Unknown', 0, ['Aatrox']), null);
  assertClose(model.shareOn('Alice', 0, ['Aatrox', 'Gwen']), 1);
});

test('record counts wins and games across champion and recency filters', () => {
  const model = new PoolModel(Array(7).fill(0));
  model.ingest(makeGame('2025-01-01', 1, { blueTop: 'Aatrox', winner: 'Blue' }));
  model.ingest(makeGame('2025-01-20', 2, { blueTop: 'Aatrox', winner: 'Red' }));
  model.ingest(makeGame('2025-02-01', 3, { blueTop: 'Gwen', winner: 'Blue' }));

  assert.deepEqual(model.record('Alice', 0), { games: 3, wins: 2 });
  assert.deepEqual(model.record('Alice', 0, 'Aatrox'), { games: 2, wins: 1 });
  assert.deepEqual(model.record('Alice', 0, null, 15), { games: 2, wins: 1 });
});

test("another player's Jungle game does not leak into Alice's Top distribution", () => {
  const weights = [0, 0, 1, 0, 0, 0, 0];
  const model = new PoolModel(weights);
  model.ingest(makeGame('2025-01-01', 1, { blueTop: 'Aatrox', redTop: 'Gwen' }));
  model.ingest(makeGame('2025-01-02', 2, { blueTop: 'Aatrox', redTop: 'Camille' }));

  const context = { date: '2025-01-03', league: 'League' };
  const before = model.distribution('Alice', 0, context);
  const jungleGame = makeGame('2025-01-03', 3, {
    blueTop: 'Aatrox',
    redTop: 'Gwen',
    bluePlayers: ['OtherTop', 'OtherPlayer', 'OtherMid', 'OtherBot', 'OtherSupport'],
    redPlayers: ['OpponentTop', 'OtherOpponent', 'OpponentMid', 'OpponentBot', 'OpponentSupport'],
  });
  model.ingest(jungleGame);
  const after = model.distribution('Alice', 0, context);

  assert.deepEqual(after, before);
});