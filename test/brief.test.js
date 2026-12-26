import assert from 'node:assert/strict';
import test from 'node:test';
import { draftBrief } from '../web/engine/brief.js';

test('draftBrief formats the date, grouped fearless champions, player pools, and ranked ban notes', () => {
  const brief = draftBrief({
    us: 'Cloud9',
    them: 'Karmine Corp',
    n: 2,
    bestOf: 5,
    date: '2026-10-15T12:00:00Z',
    used: new Map([['Rumble', 1], ['Lee Sin', 2], ['Vi', 1]]),
    forecast: [
      { player: 'Hazel (Costin Pestritu)', role: 0, games: [{ n: 1, left: 0.9, picks: [] }, { n: 2, left: 0.75, picks: [] }] },
      { player: 'Jankos', role: 1, games: [{ n: 2, left: 0.6, picks: [] }] },
    ],
    likely: [
      { player: 'Hazel (Costin Pestritu)', role: 0, dist: [
        { champion: 'Gwen', p: 0.2 }, { champion: 'Aatrox', p: 0.5 }, { champion: 'Camille', p: 0.3 }, { champion: 'Rumble', p: 0.1 },
      ] },
      { player: 'Jankos', role: 1, dist: [
        { champion: 'Vi', p: 0.35 }, { champion: 'Lee Sin', p: 0.45 }, { champion: 'Jarvan IV', p: 0.2 },
      ] },
    ],
    bans: [
      { champion: 'Rumble', player: 'Hazel (Costin Pestritu)', chance: 0.4, record: { games: 5, wins: 3 } },
      { champion: 'Vi', player: 'Jankos', chance: 0.3, record: { games: 4, wins: 1 } },
      { champion: 'Ahri', player: 'Player 3', chance: 0.2, record: { games: 3, wins: 2 } },
      { champion: 'Gwen', player: 'Player 4', chance: 0.1, record: { games: 2, wins: 1 } },
      { champion: 'Jinx', player: 'Player 5', chance: 0.08, record: { games: 1, wins: 1 } },
      { champion: 'Leona', player: 'Player 6', chance: 0.05, record: { games: 2, wins: 0 } },
    ],
  });

  assert.equal(brief, [
    'Cloud9 vs Karmine Corp, game 2 of 5, 2026-10-15',
    'Gone: G1 Rumble, Vi. G2 Lee Sin.',
    '',
    'Hazel (Top): 75% open; Aatrox 50%, Camille 30%, Gwen 20%.',
    'Jankos (Jungle): 60% open; Lee Sin 45%, Vi 35%, Jarvan IV 20%.',
    '',
    'Bans to talk about (team pick chance, player W-L in the past year):',
    'Rumble, Hazel: 40%, 3-2',
    'Vi, Jankos: 30%, 1-3',
    'Ahri, Player 3: 20%, 2-1',
    'Gwen, Player 4: 10%, 1-1',
    'Jinx, Player 5: 8%, 1-0',
  ].join('\n'));
});

test('draftBrief calls an unused series clear and keeps the bans section when empty', () => {
  assert.equal(draftBrief({
    us: 'Us', them: 'Them', n: 1, bestOf: 3, date: '2026-01-02', used: new Map(),
    forecast: [], likely: [], bans: [],
  }), 'Us vs Them, game 1 of 3, 2026-01-02\nGone: nothing yet.\n\nBans to talk about (team pick chance, player W-L in the past year):');
});
test('finished draft has locked picks rather than misleading future alternatives', () => {
  const text = draftBrief({ us:'C9',them:'KC',n:5,bestOf:5,date:'2026-10-15',used:new Map(),
    forecast:[], likely:[{role:0,player:'Canna',dist:[]}], bans:[],locks:['Ambessa'],bansDone:true });
  assert.match(text,/locked Ambessa/);
  assert.match(text,/Ban phase complete/);
  assert.doesNotMatch(text,/talk about/);
});
