import { ROLES } from './dataset.js';

/** Tournament draft order. `first` is the team with first pick. */
export const SEQUENCE = [
  ...['first', 'second', 'first', 'second', 'first', 'second'].map((team, i) => ({ team, kind: 'bans', slot: Math.floor(i / 2) })),
  { team: 'first', kind: 'picks', slot: 0 }, { team: 'second', kind: 'picks', slot: 0 }, { team: 'second', kind: 'picks', slot: 1 },
  { team: 'first', kind: 'picks', slot: 1 }, { team: 'first', kind: 'picks', slot: 2 }, { team: 'second', kind: 'picks', slot: 2 },
  { team: 'second', kind: 'bans', slot: 3 }, { team: 'first', kind: 'bans', slot: 3 }, { team: 'second', kind: 'bans', slot: 4 }, { team: 'first', kind: 'bans', slot: 4 },
  { team: 'second', kind: 'picks', slot: 3 }, { team: 'first', kind: 'picks', slot: 3 }, { team: 'first', kind: 'picks', slot: 4 }, { team: 'second', kind: 'picks', slot: 4 },
];

const five = () => [null, null, null, null, null];
export const emptyGame = (usFirst = true) => ({ usFirst, us: { bans: five(), picks: five() }, them: { bans: five(), picks: five() }, winner: null });
export const sideOf = (game, team) => ((team === 'first') === game.usFirst ? 'us' : 'them');

/** Rebuilds one historical game as it stood after `step` draft actions. */
export function fromHistory(record, us, step = SEQUENCE.length) {
  const usFirst = record.first.team === us;
  const game = emptyGame(usFirst);
  SEQUENCE.slice(0, step).forEach(({ team, kind, slot }) => { game[sideOf(game, team)][kind][slot] = record[team][kind][slot]; });
  if (step >= SEQUENCE.length) game.winner = record.winner === us ? 'us' : 'them';
  return game;
}

export const picksOf = (game) => [...game.us.picks, ...game.them.picks].filter(Boolean);
export const bansOf = (game) => [...game.us.bans, ...game.them.bans].filter(Boolean);
/** Champions gone for the series: everything picked in earlier games, with the game that used it. */
export function usedBefore(games, index) {
  const used = new Map();
  games.slice(0, index).forEach((g, i) => { for (const c of picksOf(g)) used.set(c, i + 1); });
  return used;
}

/** Fits up to five picks to roles by trying every assignment and keeping the most usual one. */
export function assignRoles(picks, roleShare) {
  const named = picks.filter(Boolean);
  let best = { score: -Infinity, roles: [] };
  const walk = (i, taken, roles, score) => {
    if (i === named.length) { if (score > best.score) best = { score, roles: [...roles] }; return; }
    ROLES.forEach((_, r) => {
      if (taken.has(r)) return;
      taken.add(r); roles.push(r);
      walk(i + 1, taken, roles, score + Math.log(roleShare(named[i], r) + 1e-4));
      taken.delete(r); roles.pop();
    });
  };
  walk(0, new Set(), [], 0);
  const out = five();
  best.roles.forEach((r, i) => { out[r] = named[i]; });
  return out;
}

/** Next empty action in draft order, or null when the draft is complete. */
export function nextSlot(game) {
  const i = SEQUENCE.findIndex(({ team, kind, slot }) => game[sideOf(game, team)][kind][slot] === null);
  return i < 0 ? null : { ...SEQUENCE[i], side: sideOf(game, SEQUENCE[i].team), index: i };
}
