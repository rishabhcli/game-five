Add plan files, so an analyst can build a plan and hand it to the head coach on another laptop.

Today a plan in progress lives in one browser tab (web/engine/tab-plan.js, `packPlan` and `restorePlan`) and cannot leave it.

Build this:
1. New file web/engine/plan-file.js with two pure functions. `planFile(state)` returns `{name, text}`: the text is the exact string from `packPlan(state)`, the name is like `game-five-cloud9-vs-karmine-corp-g3.json` (lower case, letters, digits and single hyphens only, game number from the last game in the plan). `openPlanFile(text, teams, champions)` returns `{state}` on success or `{error}` with one plain sentence a coach can act on. Tell these cases apart: not a plan file at all, a team that is not in this dataset, and a plan that breaks the draft rules. Use `restorePlan` for the validation. Do not write a second validator.
2. In plan mode only, two buttons next to "Start over" in web/app.js: "Save file" and "Open file". Save downloads the file through a Blob URL and revokes the URL afterwards. Open uses a hidden file input. If the current plan already has entries, opening a file must use the same confirmation dialog pattern as `confirmReset` before it replaces anything. A bad file must leave the current plan exactly as it was and show the error in the existing `#status` live region and next to the buttons.
3. After a file opens, the board, forecasts and team selects must match the plan in the file, and the plan must be stored in the tab as usual. Move keyboard focus to the entry field, or to the board heading if the plan is finished.
4. New file test/plan-file.test.js with node:test. Cover the round trip for a plan in game 3, the file name for team names with dots, accents or apostrophes, and each of the three errors.

Rules: follow .junie/guidelines.md. No packages. Do not touch scripts/, data/, web/data/, the model files or existing tests. If an existing test fails, stop and say so. Run `node --test` at the end and report the result. Finish with a short list of what you changed and anything you are unsure about.
