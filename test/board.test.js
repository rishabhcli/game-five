import assert from 'node:assert/strict';
import test from 'node:test';
import { SEQUENCE, assignRoles, emptyGame, fromHistory, nextSlot, sideOf, usedBefore } from '../web/engine/board.js';

test('the 20-step sequence gives each team five bans and five picks', () => {
  assert.equal(SEQUENCE.length, 20);
  for (const team of ['first', 'second']) {
    assert.equal(SEQUENCE.filter((step) => step.team === team && step.kind === 'bans').length, 5);
    assert.equal(SEQUENCE.filter((step) => step.team === team && step.kind === 'picks').length, 5);
  }
});

test('fromHistory rebuilds the board at steps 0, 7, and 20', () => {
  const record = {
    first: { team: 'Blue', bans: ['FB0', 'FB1', 'FB2', 'FB3', 'FB4'], picks: ['FP0', 'FP1', 'FP2', 'FP3', 'FP4'] },
    second: { team: 'Red', bans: ['SB0', 'SB1', 'SB2', 'SB3', 'SB4'], picks: ['SP0', 'SP1', 'SP2', 'SP3', 'SP4'] },
    winner: 'Blue',
  };

  assert.deepEqual(fromHistory(record, 'Blue', 0), emptyGame(true));
  assert.deepEqual(fromHistory(record, 'Blue', 7), {
    usFirst: true,
    us: { bans: ['FB0', 'FB1', 'FB2', null, null], picks: ['FP0', null, null, null, null] },
    them: { bans: ['SB0', 'SB1', 'SB2', null, null], picks: [null, null, null, null, null] },
    winner: null,
  });
  assert.deepEqual(fromHistory(record, 'Blue', 20), {
    usFirst: true,
    us: { bans: record.first.bans, picks: record.first.picks },
    them: { bans: record.second.bans, picks: record.second.picks },
    winner: 'us',
  });
});

test('usedBefore includes prior games but ignores the current game', () => {
  const previous = emptyGame();
  previous.us.picks[0] = 'Rumble';
  previous.them.picks[2] = 'Lee Sin';
  const current = emptyGame();
  current.us.picks[0] = 'Vi';

  assert.deepEqual(usedBefore([previous, current], 1), new Map([['Rumble', 1], ['Lee Sin', 1]]));
});

test('assignRoles restores usual roles when picks arrive out of order', () => {
  const usualRole = { Sera: 4, Aatrox: 0, Jinx: 3, Ahri: 2, Vi: 1 };
  const assigned = assignRoles(['Sera', 'Aatrox', 'Jinx', 'Ahri', 'Vi'], (champion, role) => (
    usualRole[champion] === role ? 1 : 0.001
  ));

  assert.deepEqual(assigned, ['Aatrox', 'Vi', 'Ahri', 'Jinx', 'Sera']);
});

test('nextSlot follows the sequence, treats an empty ban as filled, and returns null when full', () => {
  const game = emptyGame();
  for (const [index, action] of SEQUENCE.entries()) {
    assert.deepEqual(nextSlot(game), { ...action, side: sideOf(game, action.team), index });
    game[sideOf(game, action.team)][action.kind][action.slot] = index === 0 ? '' : `action-${index}`;
  }
  assert.equal(nextSlot(game), null);
});
test('entry rejects punctuation and ambiguous prefixes without substituting a different pick', async () => {
  const {resolveEntry} = await import('../web/engine/board.js');
  const pick = text => resolveEntry(text,['Ahri','Ashe','Viktor',"Kai'Sa"],new Map([['Vi',1]]),new Set(['Vi',"K'Sante"]));
  assert.match(pick('!!!').error,/Enter/);
  assert.match(pick('a').error,/Ahri, Ashe/);
  assert.match(pick('Vi').error,/game 1/);
  assert.match(pick('ksante').error,/already/);
  assert.equal(pick('Kaisa').champion,"Kai'Sa");
  assert.equal(pick('vik').champion,'Viktor');
});
test('a malformed deep link cannot create a missing or fractional draft step', async () => {
  const {bounded} = await import('../web/engine/board.js');
  for (const v of [null,'','oops','1.5','Infinity']) assert.equal(bounded(v,5,1,5),5);
  assert.equal(bounded('-9',5,1,5),1);
  assert.equal(bounded('21',0,0,20),20);
});

import {undoEntry} from '../web/engine/board.js';
import {readFileSync} from 'node:fs';
import {unpack} from '../web/engine/dataset.js';
import {seriesIndex} from '../web/engine/series.js';

test('every visible prefix is actionable, including the seven drafts with a skipped ban', () => {
  const data=unpack(JSON.parse(readFileSync(new URL('../web/data/games.json',import.meta.url))));
  for (const series of seriesIndex(data).records.values()) for (const record of series) {
    for (const side of [record.first,record.second]) for (let i=0;i<=SEQUENCE.length;i++) {
      const g=fromHistory(record,side.team,i);
      assert.equal(nextSlot(g)?.index ?? SEQUENCE.length,i);
      if (i < SEQUENCE.length) assert.equal(g.winner,null);
    }
  }
});
test('a rehearsal can undo its own actions, never the real prefix or final result', () => {
  const g=emptyGame(false);g.them.bans[0]='A';g.us.bans[0]='';
  assert.equal(undoEntry(g,1),true);assert.equal(nextSlot(g).index,1);
  assert.equal(undoEntry(g,1),false);assert.equal(g.them.bans[0],'A');
  g.winner='us';assert.equal(undoEntry(g),false);
});
