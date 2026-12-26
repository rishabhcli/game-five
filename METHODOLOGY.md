# Method

## Data

5,784 games from the top leagues and international events, January 12, 2025 to November 14, 2026, with bans and picks in order. Another 193 games were dropped because the source had no pick order for them.

Fearless series were found from the drafts themselves: a series counts when no champion was picked twice in it. All 1,948 multi-game series left after cleaning qualify.

Since 2026 a team can have first pick from either side of the map. The source lists the first-pick team first, so sides are matched to drafts by comparing the five champions.

## The opening forecast

The replay starts before the first ban. The model gets both starting lineups, their roles, the patch, the league, the game number and the champions already used in this series. It never sees a ban or a pick from the game being scored. Matches with identical timestamps are scored as a group before any enters the history.

Each role's candidate set is the champions seen in that role before the match, minus those already picked in the series. A softmax turns nine weighted features into a distribution. The features are logged after smoothing. In order: worldwide role share (7-day half-life), league role share (21 days), player counts (30 and 180 days), the 30-day count and worldwide share each interacted with series depth, overall presence (10 days), patch role share (14 days) and ban share (10 days). A missing patch gives all champions the same patch feature. The current weights are in web/engine/opening.js.

For model selection, fit July through September 2025 and check October through December 2025. The original fit used all bans. On the same 2,370 opening picks the new fit reduced log loss from 2.6714 to 2.6125. Reproduce with node scripts/fit.mjs --validate and add --legacy for the comparison. The final fit uses July through December 2025. Of 11,550 picks in multi-game series, 29 had no previous appearance in the role and could not enter the fit.

## The 2026 test

The test includes 1,021 multi-game series with consecutive game numbers. It leaves out 152 single games and one isolated game 2. All 28,180 picks count, including 57 unseen choices that count as misses. Log loss floors the probability at one in a million. At the same opening position, the new fit reduced log loss from 2.6525 to 2.5964 and raised top-five accuracy from 64.8% to 65.3%. The top choice alone was right 19.2% of the time.

The role baseline uses the same legal list, sorted by recent worldwide share. Game Five led it by 1.67 percentage points overall (95% interval 1.28 to 2.03) and 3.93 points in game 5 (0.98 to 6.72). The intervals resample whole series 2,000 times with both predictions paired. Only 61 series reached game 5. The final baseline keeps the game number but allows previously used champions. See web/data/backtest.json for sample sizes and results by role and league.

The older all-bans diagnostic on 29,710 picks gets 76.2%. Four of those bans occur after six picks, and the sample includes single games. That figure cannot describe a forecast before draft. The opening test also does not validate every intermediate board, role guess or simulated later game.

## What a ban takes away

The ban list needed a price, so I tested whether comfort is worth anything. A logistic regression predicts the winner from team rating, side and how many recent games each player had on the champion they picked. The numbers are coefficients with standard errors in brackets.

| | 2025 | 2026 | Both |
|-|-|-|-|
| Games | 2,214 | 2,971 | 5,185 |
| Rating gap, per 100 points | 0.591 (0.045) | 0.466 (0.032) | 0.509 (0.026) |
| Blue side | 0.201 (0.046) | 0.174 (0.040) | 0.185 (0.031) |
| Comfort of the five picks | 0.348 (0.138) | 0.213 (0.114) | 0.277 (0.088) |

Comfort points the same way in both years and is small next to the rating gap. Adding it to a model fitted on 2025 moves the log loss on 2026 games from 0.6463 to 0.6455, which is next to nothing. It is enough to rank bans against each other and too weak to predict a winner.

The Points column is the comfort an opponent is expected to lose if a champion is banned, minus what our own players lose, times that coefficient. Replays use the 2025 value so they never lean on their own results. Plan mode uses both years. The score is a comparison of modeled comfort, not a measured change in the chance of winning.

I also tried two measures of how used up a pool is. In games 2 to 5, having more recent champions still open was linked to winning (0.279, standard error 0.128), but the share of the pool already used was not, and neither held up in games 4 and 5 alone, where there are only 384 games. So the app shows what is left and makes no claim that running a pool dry wins a series.

## Who would have used the ban target?

Before the first ban I recorded two calls for each side: the board's top comfort target and the most contested legal champion worldwide. Contest counts include picks and bans, with a ten-day half-life. Both rules exclude previous picks in the series. Neither sees the current draft. Only after recording the calls did I look at all ten ban slots and both final lineups.

Across 2,818 games there are 5,636 team perspectives. The board's target stayed open 3,793 times and the opponent picked it 1,143 times (1,137 in the named role). The most contested champion stayed open 1,026 times and went to the opponent 351 times. Those denominators differ, so comparing the two percentages would be misleading.

### Same opening, two different choices

Both targets survived bans in 657 perspectives. The rules agreed 39 times, including seven of those 657. For the 650 remaining perspectives across 343 series, the opponent picked only the board target 137 times, only the most contested target 167 times, both 54 times and neither 292 times.

| Who picked the target? | Game Five | Most contested |
|---|---:|---:|
| Opponent | 191 (29.4%) | 221 (34.0%) |
| Our side | 101 (15.5%) | 230 (35.4%) |
| Neither team | 358 (55.1%) | 199 (30.6%) |

The opponent chose the most contested champion more often. Game Five trailed by 4.62 percentage points (95% interval: -9.52 to -0.15). Including agreements, the gap was -4.57 points across 657 perspectives (95% interval: -9.50 to 0.00).

A ban removes a pick from both teams. As a second check, give one point if the opponent took the target, subtract one if our side took it and count zero if neither did. Game Five scored 90 and most contested scored -9 across the same 650 perspectives. The difference was 15.23 per 100 perspectives (95% interval: 8.23 to 21.66). This measure gives equal weight to denying their pick and keeping ours. A coach might value those differently.

| Open disagreements | Views | Series | Opponent took board / contested | Our side took board / contested |
|---|---:|---:|---:|---:|
| Game 1 | 284 | 196 | 70 / 99 | 46 / 112 |
| Game 2 | 210 | 148 | 70 / 69 | 29 / 64 |
| Games 3 to 5 | 156 | 105 | 51 / 53 | 26 / 54 |

The late sample is small. Its opponent pick gap was -1.28 points (95% interval: -11.69 to 8.81). Each interval uses 2,000 paired bootstrap draws of the contributing series. Both teams and every eligible game in a sampled series travel together. Each perspective has equal weight. A series can contribute to several depth rows.

Real coaches picked the bans. Only 650 of 5,636 perspectives let us observe both different targets, and one team's first pick can take the option away from the other. These counts describe what happened when both were left open. They cannot establish what would have happened after a ban or whether either policy wins more games.

Reproduce with `node scripts/ban-check.mjs`. The counts, exclusions and intervals are in `web/data/ban-check.json`.

## Limits

- It only knows official games. Scrims, solo queue and picks a team is hiding are invisible to it.
- It does not know matchups, team compositions or patch notes. The Points column leaves champion strength out completely.
- A new patch takes about a week of games to show up.
- Lineups in plan mode are each team's most recent one. A roster move needs one game before it shows.
