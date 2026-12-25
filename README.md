# Game Five

A draft planner for fearless League of Legends series. It shows which champions each opposing player still has left going into games 3, 4 and 5, what they are likely to lock next, and what each ban takes from them.

In a fearless series a champion picked by either team is gone for both teams until the series ends. By game 5 that is 40 champions. Coaches keep track of it in spreadsheets, and the question that decides late games is hard to answer from one: what does this player have left?

## What a coach does with it

**Replay a series.** Pick any fearless series from 2026 and step through each draft one ban or pick at a time. The forecast only uses games played before that draft. The app opens on game 5 of Cloud9 against Karmine Corp from the Worlds 2026 Play-In.

**Plan a series.** Choose the opponent, type bans and picks as they happen, and mark who won. Champions used earlier in the series are refused, with the game that used them. The pools, forecasts and ban list update after every entry.

For each opposing player the screen shows:

- their recent champion pool, with used champions struck out and tagged with the game that used them
- the share of that pool still open now, and the expected share going into each later game
- the five champions they are most likely to pick, with percentages

Click any champion to see the games behind the number. "Copy brief" puts a plain-text summary on the clipboard for the team chat. "Print sheet" gives one page for the draft room.

## Does it work?

Every fearless game from January 1 to November 14, 2026 was forecast from earlier games only: 29,710 picks. The weights were fitted on July to December 2025 and not touched after that. The table shows how often the champion a player locked was among the first five listed.

| | All games | Game 1 | Game 2 | Game 3 | Game 4 | Game 5 |
|-|-|-|-|-|-|-|
| Game Five | 76% | 77% | 77% | 75% | 73% | 69% |
| Same model without the used-champion list | 63% | 77% | 65% | 46% | 30% | 20% |
| Role meta only | 74% | 75% | 75% | 72% | 71% | 65% |
| Player history only | 65% | 65% | 66% | 65% | 66% | 62% |

Role meta gets close by itself. Player history adds two points overall and four in game 5. [METHODOLOGY.md](METHODOLOGY.md) has the rest, including a win-rate study and what the ban numbers leave out.

## Run it

No packages to install and no build step. Node 22 and Python 3 are enough.

```
git clone https://github.com/rishabhcli/game-five
cd game-five
npm run dev        # http://localhost:4173
npm test
```

The packed dataset is in `web/data/games.json`. To rebuild everything from the source:

```
npm run fetch        # Leaguepedia, about 2 minutes with pauses for the rate limit
npm run build:data
npm run fit
npm run backtest
npm run study        # win-rate study and ban check
```

## Layout

- `web/engine/` is the model and the draft rules, shared by the browser and the scripts
- `web/app.js` and `web/style.css` are the interface
- `scripts/` fetches data, fits the weights and runs the tests against real drafts
- `test/` is the test suite
- `docs/junie/` has the prompts given to JetBrains Junie and its full output

## How it was built

JetBrains Junie wrote the test suites and the scouting brief, and reviewed the whole repository for bugs. [AI_SHOWCASE.md](AI_SHOWCASE.md) covers what it did, what it found and what was changed because of it. Claude Code was used for the model, the scripts and the interface.

## Data and legal

Draft data comes from [Leaguepedia](https://lol.fandom.com) under CC BY-SA 3.0. The packed file in `web/data/` keeps that license. The code is MIT.

Game Five isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
