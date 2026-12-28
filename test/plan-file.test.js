import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyGame, SEQUENCE, sideOf } from '../web/engine/board.js';
import { packPlan } from '../web/engine/tab-plan.js';
import { openPlanFile, planFile } from '../web/engine/plan-file.js';

const teams = ['North', 'South'];
const champions = new Set(Array.from({ length: 60 }, (_, i) => `C${i}`));
const round = (n, count, winner = null) => {
  const game = emptyGame(n % 2 === 0);
  game.winner = winner;
  SEQUENCE.slice(0, count).forEach((action, i) => {
    game[sideOf(game, action.team)][action.kind][action.slot] = action.kind === 'bans' && i % 5 === 0 ? '' : `C${n * 20 + i}`;
  });
  return game;
};
const plan = (overrides = {}) => ({
  mode: 'plan', us: 'North', them: 'South', bestOf: 5, game: 2, view: 'them', step: 0,
  plan: [round(0, 20, 'us'), round(1, 20, 'them'), round(2, 7)], compare: null, pair: null,
  ...overrides,
});

test('plan file round trips a plan in game 3 without changing its packed text', () => {
  const state = plan();
  const file = planFile(state);
  assert.equal(file.text, packPlan(state));
  assert.equal(file.name, 'game-five-north-vs-south-g3.json');
  assert.deepEqual(openPlanFile(file.text, teams, champions), { state });
});

test('plan file names normalize dots, accents, and apostrophes', () => {
  const { name } = planFile(plan({ us: 'CLOUD9.Academy', them: "Karmíne d'Azur" }));
  assert.equal(name, 'game-five-cloud9-academy-vs-karmine-d-azur-g3.json');
  assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*\.json$/);
});

test('openPlanFile distinguishes a non-plan file, an unknown team, and a rules violation', () => {
  assert.deepEqual(openPlanFile('not json', teams, champions), {
    error: 'That is not a Game Five plan. Choose a file made with Save file.',
  });

  const unknownTeam = packPlan(plan({ them: 'Unknown Club' }));
  assert.deepEqual(openPlanFile(unknownTeam, teams, champions), {
    error: 'This copy has no recent games for Unknown Club. Check that both laptops run the same version.',
  });

  const invalid = JSON.parse(packPlan(plan()));
  invalid.rounds[2].actions[2] = invalid.rounds[2].actions[1];
  assert.deepEqual(openPlanFile(JSON.stringify(invalid), teams, champions), {
    error: 'A ban or pick in that file breaks the draft rules, so it was not opened.',
  });
});
