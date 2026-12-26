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

/** Only our completed games count. Passes and the visible draft are not earlier bans. */
export function previousBans(board, index) {
  const counts = new Map();
  for (const game of board.slice(0,index)) {
    for (const c of new Set(game.us.bans.filter(Boolean))) counts.set(c,(counts.get(c) ?? 0)+1);
  }
  return counts;
}

/** Keep ranked suggestions first, then our earlier bans and all other legal choices. */
export function banGroups(analysis, counts) {
  const available = new Set(analysis.options());
  const ranked = analysis.board.map(b=>b.champion).filter(c=>available.delete(c));
  const earlier = [...counts.keys()].filter(c=>available.delete(c))
    .sort((a,b)=>counts.get(b)-counts.get(a) || a.localeCompare(b));
  return [['Shortlist',ranked],['Our earlier bans',earlier],['Other open champions',[...available]]]
    .filter(([,list])=>list.length);
}

export const points = value => Math.abs(value)<.005 ? '0.00' : value.toFixed(2);

/** A rank is meaningful only inside the candidate pool, not across every legal ban. */
export function outsideReason(analysis, pick) {
  if (analysis.board.some(b=>b.champion===pick.champion)) return '';
  if (!pick.target) return 'No open opponent role has a forecast for this pick.';
  if (!analysis.candidates.has(pick.champion)) return 'Outside the top ten picks for each open opponent role.';
  const floor = analysis.board.at(-1);
  if (!floor) return 'No ranked bans.';
  if (pick.cost === floor.cost) return `Tied on comfort with ${floor.champion}. Team pick chance breaks ties first.`;
  const detail = points(pick.cost) === points(floor.cost) ? ' before rounding' : '';
  return `Below the top ${analysis.board.length}: ${points(pick.cost)} net vs ${points(floor.cost)} for ${floor.champion}${detail}.`;
}
