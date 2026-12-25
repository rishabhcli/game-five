Write a test suite for web/engine/dataset.js and web/engine/pool-model.js in test/pool-model.test.js using node:test and node:assert/strict. No new packages.

Build small synthetic games by hand in a helper (see unpack() in dataset.js for the game shape). Cover:
1. unpack round trip on a two-game packed fixture, including a missing ban (-1 becomes null).
2. shortName strips the wiki suffix, and dayNumber differences equal real day gaps across a month boundary.
3. distribution() sums to 1 within 1e-9, is sorted, and never contains an excluded champion.
4. Fading: after ingesting an old game and a much newer one on different champions, the newer champion has the larger `own` value. Check the actual decay: a pick exactly 30 days old counts as 0.5 of a fresh one (recent pool half-life is 30 days).
5. shareOn() returns null for an unknown player, and shares over all champions a player has used sum to 1.
6. record() counts games and wins correctly and respects the sinceDays window.
7. No leakage: distribution() called before ingest(game) is unchanged by later ingesting a game for a different player in a different role.

Run `node --test` and fix the tests until they pass. If a test exposes a real bug in the engine, do not change the engine: leave the test failing and describe the bug in your final message.
