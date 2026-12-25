# Game Five: notes for coding agents

Fearless draft series planner for League of Legends coaching staff. In a fearless series a champion picked by either team is gone for both teams for the rest of the series.

- Plain ES modules, no runtime dependencies, no build step. The same engine files in `web/engine/` run in Node and in the browser.
- `scripts/` holds data, fitting and backtest scripts. `web/` is the static site. Tests live in `test/` and run with `node --test`.
- Never let a prediction see the game it is predicting. `PoolModel.ingest(game)` is called after scoring, never before.
- Every number shown to a coach needs a sample size next to it.
- No Riot Games artwork, logos or champion images. Champion names as text only.
- Keep functions small, comments short, names plain. Do not add packages.
