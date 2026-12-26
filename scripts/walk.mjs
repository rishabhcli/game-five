// Never include a simultaneous match, even when it appears earlier in the file.
export function walk(games, model, until, predict) {
  const used = new Map();
  for (let i = 0; i < games.length && games[i].date < until;) {
    let j = i + 1;
    while (j < games.length && games[j].date === games[i].date) j++;
    for (const game of games.slice(i, j)) predict(game, used.get(game.series) ?? new Set());
    for (const game of games.slice(i, j)) {
      model.ingest(game);
      if (!used.has(game.series)) used.set(game.series, new Set());
      for (const c of [...game.first.comp, ...game.second.comp]) used.get(game.series).add(c);
    }
    i = j;
  }
}

export function completeSeries(games) {
  return new Set([...Map.groupBy(games, g => g.series)].filter(([, series]) =>
    series.length >= 2 && series.length <= 5 && series.every((g, i) => g.fearless && g.n === i + 1)
  ).map(([key]) => key));
}
