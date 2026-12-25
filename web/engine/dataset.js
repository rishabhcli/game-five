/** Reads the packed draft log back into game objects. Shared by the browser and Node. */
export const ROLES = ['Top', 'Jungle', 'Mid', 'Bot', 'Support'];

export function unpack({ dict, games }) {
  const s = (i) => (i < 0 ? null : dict[i]);
  const side = ([team, players, comp, bans, picks]) => ({
    team: s(team), players: players.map(s), comp: comp.map(s), bans: bans.map(s), picks: picks.map(s),
  });
  return games.map(([series, n, date, league, event, patch, blue, winner, fearless, first, second]) => ({
    series: s(series), n, date, league: s(league), event: s(event), patch: s(patch), blue: s(blue), winner: s(winner),
    fearless: fearless === 1, first: side(first), second: side(second),
  }));
}

/** "Hazel (Costin Pestritu)" is a wiki page name. Coaches know him as Hazel. */
export const shortName = (player) => player.replace(/\s*\(.*\)$/, '');
export const dayNumber = (date) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / 86400000;
