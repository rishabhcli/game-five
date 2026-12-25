Two jobs. Read web/engine/planner.js, web/engine/board.js and web/app.js first.

Job A. Create web/engine/brief.js exporting `draftBrief(s)`, a pure function that returns a plain-text scouting brief a coach can paste into a team chat. Input object:
{ us, them, n, bestOf, date, used: Map<champion, gameNumber>, forecast: [{ player, role, games: [{ n, left, picks: [{ champion, p }] }] }], likely: [{ player, role, dist: [{ champion, p }] }], bans: [{ champion, player, chance, record: { games, wins } }] }
Output, in this order, with "\n" line breaks:
- First line: `<us> vs <them>, game <n> of <bestOf>` and the date as given (YYYY-MM-DD only).
- `Gone:` followed by used champions grouped by game, for example `Gone: G1 Rumble, Lee Sin. G2 Vi, Jayce.` or `Gone: nothing yet.`
- A blank line, then one line per opposing player: short name, role, percent of recent pool still open, then the top three likely champions with percentages.
- A blank line, then `Bans to talk about:` and up to five lines: champion, player short name, chance as a percent, record as W-L on that champion.
Use shortName and ROLES from dataset.js. No DOM access. No emojis, no markdown.

Job B. Add test/brief.test.js for draftBrief, and test/board.test.js covering web/engine/board.js: the 20-step SEQUENCE gives each team five bans and five picks; fromHistory at steps 0, 7 and 20; usedBefore ignores the current game; assignRoles puts champions in their usual roles even when picks arrive out of order; nextSlot walks the order and returns null when full, and an empty string counts as a skipped ban.

Do not edit app.js or any existing engine file. No new packages. Run `node --test` until everything passes. If you find a bug in existing code, leave it alone and describe it in your final message.
