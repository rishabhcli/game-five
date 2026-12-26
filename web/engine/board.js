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
  SEQUENCE.slice(0, step).forEach(({ team, kind, slot }) => {
    const value = record[team][kind][slot];
    // An observed pass consumes the slot. Only unseen actions remain null.
    game[sideOf(game, team)][kind][slot] = kind === 'bans' && !value ? '' : value;
  });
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

const normalize = text => text.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Exact names win, including illegal names. Never silently substitute another champion. */
export function resolveEntry(text, legal, used, excluded) {
  const key = normalize(text);
  if (!key) return { error:'Enter a champion name.' };
  for (const [c,n] of used) if (normalize(c) === key) return { error:`${c} was used in game ${n}.` };
  for (const c of excluded) if (normalize(c) === key) return { error:`${c} was already picked or banned this game.` };
  const matches = legal.filter(c => normalize(c).startsWith(key));
  const exact = matches.find(c => normalize(c) === key);
  if (exact || matches.length === 1) return { champion:exact ?? matches[0] };
  if (!matches.length) return { error:'No legal champion by that name. Check the spelling or pick from the list.' };
  return { error:`Type more letters. Matches include ${matches.slice(0,3).join(', ')}.` };
}

export function bounded(value, fallback, min, max) {
  const n = Number(value);
  return value !== null && value !== '' && Number.isInteger(n) ? Math.max(min, Math.min(n, max)) : fallback;
}

/** Undo only the actions a coach entered. A replay prefix stays frozen. */
export function undoEntry(game, floor = 0) {
  const index = (nextSlot(game)?.index ?? SEQUENCE.length) - 1;
  if (index < floor || game.winner) return false;
  const {team,kind,slot}=SEQUENCE[index];
  game[sideOf(game,team)][kind][slot]=null;
  return true;
}
