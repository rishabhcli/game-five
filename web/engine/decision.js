/** Reweight only the legal choices remaining after this hypothetical ban. */
export function alternative(dist, champion) {
  const open = dist.filter(d => d.champion !== champion);
  const mass = open.reduce((sum,d) => sum + d.p, 0);
  return mass > 0 ? { ...open[0], p:open[0].p / mass } : null;
}

/** Compare final role assignments only after the draft has been revealed. */
export function grade(opening, picks) {
  const rows = opening.map(({player,role,dist}) => {
    const champion = picks[role];
    const rank = dist.findIndex(d => d.champion === champion) + 1;
    return { player, role, champion, rank:rank || null, hit:rank > 0 && rank <= 5 };
  });
  return { rows, hits:rows.filter(r => r.hit).length };
}

/** Most frequently picked or banned worldwide, with the same exclusions as the board.
 * A common decay factor leaves the order of the raw presence counts unchanged. */
export function mostContested(model, excluded) {
  let best = null, score = -Infinity;
  for (const [champion, count] of model.presence.raw) {
    if (!excluded.has(champion) && count > score) { best = champion; score = count; }
  }
  return best;
}

/** One observation, after the draft only. Never classify an unavailable target as unused. */
export function outcome(current, champion, us, them) {
  if (!current.winner || !champion) return null;
  for (const [side, team] of [[current.us, us], [current.them, them]]) {
    if (side.bans.includes(champion)) return `${team} banned ${champion}`;
    if (side.picks.includes(champion)) return `${team} picked ${champion}`;
  }
  return `${champion} went unused`;
}

export function comparisonPair(primary, contested, shortlist, options) {
  const choices = [...new Set([primary, contested, ...shortlist, ...options])].filter(c=>options.includes(c));
  return choices.slice(0,2);
}

/** Independent forecasts may name the same replacement; it cannot be taken twice. */
export function sharedFallback({target,own,champion}) {
  if (!target || !own) return null;
  const a = alternative(target.dist,champion), b = alternative(own.dist,champion);
  return a && a.champion === b?.champion ? a.champion : null;
}
