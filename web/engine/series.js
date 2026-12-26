/** The replay picker and the test cohort must accept the same sequence of game numbers. */
export function completeSeries(games) {
  const groups = new Map();
  for (const game of games) {
    if (!groups.has(game.series)) groups.set(game.series, []);
    groups.get(game.series).push(game);
  }
  return new Set([...groups].filter(([, series]) =>
    series.length >= 2 && series.length <= 5 && series.every((g, i) => g.fearless && g.n === i + 1)
  ).map(([key]) => key));
}

export function seriesIndex(games, from = '2026-01-01') {
  const complete = completeSeries(games);
  const records = new Map(), teams = new Map(), recent = new Map();
  for (const g of games) {
    if (g.date < from) continue;
    const pair = [g.first.team, g.second.team];
    if (g.date >= '2026-06-01') for (const team of pair) recent.set(team, (recent.get(team) ?? 0) + 1);
    if (!complete.has(g.series)) continue;
    if (!records.has(g.series)) {
      records.set(g.series, []);
      for (const team of pair) {
        if (!teams.has(team)) teams.set(team, []);
        teams.get(team).push({id:g.series,date:g.date,them:pair.find(t => t !== team),event:g.event});
      }
    }
    records.get(g.series).push(g);
  }
  for (const list of teams.values()) list.reverse();
  const replay = [...teams.keys()].sort((a,b)=>a.localeCompare(b));
  return { records, teams, replay, plan:replay.filter(t=>recent.get(t) >= 10) };
}
