Your review (docs/junie/03-review.log) found five bugs. They are now fixed in web/engine/planner.js, web/engine/pool-model.js, web/engine/brief.js and web/app.js. Read those files, then write test/planner.test.js with node:test and node:assert/strict so the engine fixes cannot regress. No new packages. Do not edit any existing file.

Cover:
1. record() on an empty model returns { games: 0, wins: 0 } instead of throwing, and its window is anchored to the asOf date you pass, not to the latest game.
2. seriesForecast() gives left: null for a player with no games on record, and a number between 0 and 1 for a known player. The expected open share never rises from one game to the next.
3. seriesForecast() is deterministic for the same seed and never lists a used or banned champion for the current game.
4. draftBrief() prints "no games on record" when left is null.
5. banBoard(): a player listed in lockedThem contributes nothing; an excluded champion never appears; cost equals theirDrop minus ourDrop; doubling the comfort option doubles cost and does not change the order.
6. draftShifts() counts only fearless games for the chosen team inside [since, until).

Use small hand-made games and real WEIGHTS from web/engine/weights.js. Run `node --test` until everything passes. If a check exposes a real bug, leave the test failing and explain it.
