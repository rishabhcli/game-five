# Game Five

A draft planner for fearless League of Legends series. It shows which champions each opposing player still has left going into games 3, 4 and 5, what they are likely to lock next, and what each ban takes from them.

Try it: https://game-five.pages.dev

In a fearless series a champion picked by either team is gone for both teams until the series ends. By game 5 that is 40 champions. Coaches keep track of it in spreadsheets, and the question that decides late games is hard to answer from one: what does this player have left?

## What a coach does with it

Replay a series. Pick either side of any of the 1,021 complete multi-game series from 2026 and step through each draft one ban or pick at a time. The forecast only uses games played before that draft. The app opens on game 5 of Cloud9 against Karmine Corp from the Worlds 2026 Play-In.

Rehearse from here. In the opening example, advance one step. Karmine Corp bans Nocturne. Choose Rehearse from here and enter Ambessa for Cloud9. The line uses only the earlier games and the actions already visible. Undo stops at the real Nocturne ban. Return to replay discards the rehearsal. No hypothetical match winner is assigned.

Plan a series. Choose from 59 teams with at least ten games since June 2026, type bans and picks as they happen, and mark who won. Champions used earlier in the series are refused, with the game that used them. The pools, forecasts and ban list update after every entry. Refreshing the same tab restores the plan, including passed bans and completed games. The URL contains only the matchup and format. Start over clears the draft after confirmation. If tab storage is blocked, the planner still works and warns that a refresh would erase it.

Hand a plan over. Save file downloads the plan. Open file loads it on another laptop, checks every ban and pick against the draft rules, and asks before it replaces a plan in progress.

Try an earlier ban. Cloud9 banned Seraphine in each of the first four games. Select her under "Our earlier bans" or open Busio's forecast and choose "Test banning Seraphine." His pick chance is 22%. Each team rounds to 23% across open roles. This ban costs Cloud9 0.17 comfort points and Karmine Corp 0.16, leaving a net of -0.01. The eighth suggestion, Zeri, scores 0.05. These are model estimates. The tool cannot tell whether repeating the ban would have won the game.

Compare bans. The first option follows the selected champion unless a saved pair is open. The second is usually the most contested champion still open. Change either to compare other champions. For example, an Ambessa ban puts K'Sante first for both top laners, but Karmine Corp has first pick. Add a pair to the brief for this step. Reveal picks shows what happened to the two original calls.

For each opposing player the screen shows:

- their recent champion pool, with used champions struck out and tagged with the game that used them
- the share of that pool still open now, and the expected share going into each later game
- the five champions they are most likely to pick, with percentages

Click a forecast or a ban recommendation to see the games behind the number. The past-year record for Canna on Ambessa links to the same ten appearances, six wins and four losses. All prior games shows 26. Switching the history window leaves the forecast alone: 20% for Canna and 21% for the team. "Copy brief" puts a plain-text summary on the clipboard for the team chat. "Print sheet" gives one page for the draft room.

Run `node scripts/review-check.mjs` for a read-only check of both sides of every replay opening. It reconstructs the legal pool from prior matches, reconciles each shortlist record with the games behind it and checks that the published paired comparison still matches.

## Does it work?

Before the first ban, the model listed the eventual pick in its top five for 65.3% of 28,180 picks. Simply ranking legal champions by recent role popularity got 63.6%. The test covers 1,021 multi-game series in 2026. Each forecast uses earlier games and the known lineup and patch. Each game 5 column has only 610 picks from 61 series.

| Top five | All | Game 1 | Game 2 | Game 3 | Game 4 | Game 5 |
|---|---|---|---|---|---|---|
| Game Five | 65.3% | 66.8% | 65.6% | 63.5% | 62.5% | 59.2% |
| Original weights | 64.8% | 67.1% | 65.0% | 62.0% | 61.1% | 58.0% |
| Role meta only | 63.6% | 65.0% | 64.4% | 61.4% | 60.1% | 55.2% |
| Forgets the series | 52.5% | 66.8% | 52.5% | 38.0% | 24.5% | 16.2% |

In the opening replay, Ambessa ranked first for Canna. Four of Karmine Corp's five picks made the top five. Kai'Sa ranked sixth for Caliste. The [method](METHODOLOGY.md) explains the comparison to the old test, which supplied all bans.

A different test asks who would give up a pick. In 650 team perspectives, the board and the most contested champion differed and both stayed open. Opponents took the board target 191 times and the most contested champion 221 times. Our side took them 101 and 230 times respectively. Open "Who picked the targets?" for the paired counts by game. The test cannot tell us which ban would have won.

## Run it

No packages to install and no build step. Node 22 and Python 3 are enough.

```
git clone https://github.com/rishabhcli/game-five
cd game-five
npm run dev        # http://localhost:4173
npm test
```

For a single-file copy, install esbuild 0.28.1 separately and run `node scripts/offline.mjs "Game Five.html"` from the repository root. Open the new file directly. It embeds the match history, reports, code, fonts and licenses. It never needs a server. If your browser disables clipboard access for local files, Print sheet still works. A new export needs a new filename.

The packed dataset is in `web/data/games.json`. To rebuild everything from the source:

```
npm run fetch        # Leaguepedia, about 2 minutes with pauses for the rate limit
npm run build:data
npm run fit
npm run backtest
npm run study        # win-rate study and ban check
```

The refresh keeps the last complete download if a request fails, a game goes missing or two pages overlap. A custom start date writes to a separate file. Rebuild the packed history and scores together, then check the updated totals before releasing. Run the optional browser checks against a local server with Playwright installed: node scripts/browser-check.mjs. These exercise narrow layouts, all 20 draft actions and interrupted data loads. node scripts/plan-file-check.mjs saves a plan in one browser and opens it in another.

## Layout

- `web/engine/` is the model and the draft rules, shared by the browser and the scripts
- `web/app.js` and `web/style.css` are the interface
- `scripts/` fetches data, fits the weights and runs the tests against real drafts
- `test/` is the test suite
- `docs/junie/` has the prompts given to JetBrains Junie and its full output

## How it was built

JetBrains Junie wrote the first test suites, the scouting brief and the plan files, and reviewed the repository for bugs twice. [AI_SHOWCASE.md](AI_SHOWCASE.md) covers what it did, what it found and what was changed because of it. Claude Code wrote the initial model, scripts and interface. ChatGPT later revised the opening model, validation and coaching interface.

## Data and legal

Draft data comes from [Leaguepedia](https://lol.fandom.com) under CC BY-SA 3.0. The packed file in `web/data/` keeps that license. The code is MIT. IBM Plex Sans and IBM Plex Sans Condensed are distributed under the [SIL Open Font License 1.1](web/fonts/LICENSE.txt).

Game Five isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
