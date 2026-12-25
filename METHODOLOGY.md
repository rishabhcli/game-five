# Method

## Data

5,784 games from the top leagues and international events, January 12, 2025 to November 14, 2026, with bans and picks in order. Another 193 games were dropped because the source had no pick order for them.

Fearless series were found from the drafts themselves: a series counts when no champion was picked twice in it. All 1,948 multi-game series left after cleaning qualify.

Since 2026 a team can have first pick from either side of the map. The source lists the first-pick team first, so sides are matched to drafts by comparing the five champions.

## The pick model

For one player before one game, every champion still legal gets a score from seven inputs:

| Input | Fades by half in | Weight |
|-|-|-|
| Share of the role worldwide | 7 days | 0.86 |
| Share of the role in this league | 21 days | 0.17 |
| Games this player had on it lately | 30 days | 0.38 |
| Games this player had on it this year | 180 days | 0.18 |
| Recent games, extra weight late in a series | | 0.05 |
| Role share, extra weight late in a series | | -0.44 |
| How often it is picked or banned at all | 10 days | 0.52 |

Scores go through a softmax, so they add up to 100% over the legal champions. The weights come from a convex fit on 12,130 picks from the second half of 2025.

The sixth weight is a finding on its own. It is negative and almost ten standard errors from zero: the deeper a series goes, the less the current meta tells you about what a player will lock.

## The test

Games were walked in order. Before each one, the model forecast all ten champions knowing the bans and the champions already used, and only then was it shown the game. No 2026 game was used to pick a weight.

The second row of the table in the README is the same model without the used-champion list. It matches in game 1, where nothing is used yet, and falls to 20% by game 5.

## What a ban takes away

The ban list needed a price, so I tested whether comfort is worth anything. A logistic regression predicts the winner from team rating, side and how many recent games each player had on the champion they picked. The numbers are coefficients with standard errors in brackets.

| | 2025 | 2026 | Both |
|-|-|-|-|
| Games | 2,214 | 2,971 | 5,185 |
| Rating gap, per 100 points | 0.591 (0.045) | 0.466 (0.032) | 0.509 (0.026) |
| Blue side | 0.201 (0.046) | 0.174 (0.040) | 0.185 (0.031) |
| Comfort of the five picks | 0.348 (0.138) | 0.213 (0.114) | 0.277 (0.088) |

Comfort points the same way in both years and is small next to the rating gap. Adding it to a model fitted on 2025 moves the log loss on 2026 games from 0.6463 to 0.6455, which is next to nothing. It is enough to rank bans against each other and too weak to predict a winner.

The Points column is the comfort an opponent is expected to lose if a champion is banned, minus what our own players lose, times that coefficient. Replays use the 2025 value so they never lean on their own results. Plan mode uses both years. In 2026 games the top of the list is under half a point of win rate three times out of four.

I also tried two measures of how used up a pool is. In games 2 to 5, having more recent champions still open was linked to winning (0.279, standard error 0.128), but the share of the pool already used was not, and neither held up in games 4 and 5 alone, where there are only 384 games. So the app shows what is left and makes no claim that running a pool dry wins a series.

## Does the top suggestion get picked?

In 2026, when the first champion on the list was left open, the opponent picked it 32% of the time, and it was almost always the player named (1,198 of 1,208 picks). Banning the most contested champion still legal does about as well, at 34%. The difference is that teams already ban that one 81% of the time and ban the top of this list 37% of the time, so it is more often something a coach has left open.

## Limits

- It only knows official games. Scrims, solo queue and picks a team is hiding are invisible to it.
- It does not know matchups, team compositions or patch notes. The Points column leaves champion strength out completely.
- A new patch takes about a week of games to show up.
- Lineups in plan mode are each team's most recent one. A roster move needs one game before it shows.
