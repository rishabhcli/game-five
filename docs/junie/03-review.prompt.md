Review this repository for real bugs. Read web/app.js, everything in web/engine/, and scripts/backtest.mjs, scripts/fit.mjs, scripts/win-study.mjs, scripts/ban-check.mjs.

Look for, in this order:
1. Data leakage: any place a prediction can see the game it predicts, or a later one.
2. Wrong numbers shown to a coach: percentages, records, sample sizes or labels that do not match what is computed.
3. Plan mode and replay mode states that break: undo, skipped bans, changing team mid-series, a series that ends early, best of 3.
4. Accessibility problems a keyboard or screen reader user would hit.

Do not change any files. Reply with a numbered list. For each finding give the file and line, what goes wrong with a concrete example, how sure you are (high, medium, low), and the smallest fix. Leave out style opinions. If a category is clean, say so.
