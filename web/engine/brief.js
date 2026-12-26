import { ROLES, shortName } from './dataset.js';

const percent = (value) => value > 0 && value < .005 ? '<1%' : `${Math.round(value * 100)}%`;
const roleName = (role) => (typeof role === 'number' ? (ROLES[role] ?? String(role)) : role);

/** Formats current series forecasts as a plain-text scouting brief. */
export function draftBrief(s) {
  const grouped = new Map();
  for (const [champion, game] of s.used) {
    const champions = grouped.get(game) ?? [];
    champions.push(champion);
    grouped.set(game, champions);
  }
  const gone = grouped.size
    ? `Gone: ${[...grouped].sort(([a], [b]) => a - b).map(([game, champions]) => `G${game} ${champions.join(', ')}`).join('. ')}.`
    : 'Gone: nothing yet.';
  const lines = [`${s.us} vs ${s.them}, game ${s.n} of ${s.bestOf}, ${s.date.slice(0, 10)}`, gone];

  if (s.likely.length) {
    lines.push('');
    for (const { player, role, dist } of s.likely) {
      const lock = s.locks?.[role];
      if (lock) { lines.push(shortName(player)+' ('+roleName(role)+'): locked '+lock+'.'); continue; }
      const forecast = s.forecast.find((item) => item.player === player && item.role === role);
      const left = forecast.games.find((game) => game.n === s.n).left;
      const top = [...dist].sort((a, b) => b.p - a.p).slice(0, 3)
        .map(({ champion, p }) => `${champion} ${percent(p)}`).join(', ');
      lines.push(`${shortName(player)} (${roleName(role)}): ${left === null ? 'no games on record' : `${percent(left)} open`}; ${top}.`);
    }
  }

  lines.push('', s.bansDone ? 'Ban phase complete.' : 'Bans to talk about (team pick chance, player W-L in the past year):');
  for (const { champion, player, chance, record } of s.bans.slice(0, 5)) {
    lines.push(`${champion}, ${shortName(player)}: ${percent(chance)}, ${record.wins}-${record.games - record.wins}`);
  }
  return lines.join('\n');
}