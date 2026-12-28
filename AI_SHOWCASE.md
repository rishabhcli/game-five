# What Junie did on this project

I ran JetBrains Junie from the terminal (Junie CLI 26.12.2) on the free Junie Lite model. It got six jobs over four days. The prompts and the full output are in [docs/junie](docs/junie), and the project rules it worked under are in [.junie/guidelines.md](.junie/guidelines.md).

| Job | Prompt | Time | Result |
|-|-|-|-|
| Test the pick model | [01-tests](docs/junie/01-tests.prompt.md) | 1 min 44 s | 7 tests, engine untouched |
| Write the scouting brief and test the draft board | [02-brief](docs/junie/02-brief.prompt.md) | 58 s | `web/engine/brief.js` and 7 more tests |
| Review the whole repository | [03-review](docs/junie/03-review.prompt.md) | 3 min 2 s | 5 bugs, all real |
| Lock the fixes in with tests | [04-regressions](docs/junie/04-regressions.prompt.md) | 1 min 18 s | 5 more tests |
| Review everything added since | [05-second-review](docs/junie/05-second-review.prompt.md) | 3 min 10 s | Nothing found, with the checks it ran |
| Build plan files | [06-plan-file](docs/junie/06-plan-file.prompt.md) | 2 min 54 s | Save file and Open file, plus 3 tests |

Claude Code wrote the initial model, scripts and interface, and ChatGPT revised them later. Junie was the second pair of eyes on both, and the first review is where that paid off.

## The bug I would have submitted

The app replays real series and says the forecast only uses earlier games. For the pick forecast that was true for 2026. For the ban list it was not. The number that turns comfort into win rate had been fitted on every game in the dataset, including the series being replayed. Junie found it, and pointed out that replays from late 2025 had the same problem with the pick weights.

The fix changed the claims as well as the code:

- replays now start in 2026, after everything the weights were fitted on
- replays use a comfort value fitted on 2025 games alone, 0.348
- testing that value on 2026 showed the effect gets smaller (0.213) and barely helps predict a winner, and [METHODOLOGY.md](METHODOLOGY.md) now says so

## The other four

- "Games in the last year" was counted back from the newest game in the data and not from the match on screen. Junie wrote a script to find the worst case: Viper on March 16, 2026, shown as 167 games when it was 154.
- Best of 3 series that ended 2-0 were missing from the replay list.
- Skipping the first ban left Undo switched off, and marking a winner twice added a game that did not exist.
- Stepping through a draft with the keyboard lost your place after every press.

## The feature it built

A plan used to live in one browser tab. An analyst could prepare a series and had no way to hand it to the head coach on another laptop. Job six was that feature: Save file and Open file in plan mode.

The prompt told Junie to reuse the validator that already guards the saved tab and to write no second one. It did. An opened file is rebuilt one legal action at a time, so a file with a repeated champion is refused and the plan on screen stays put. It also matched the existing confirmation dialog, so opening a file over a plan in progress asks first.

Junie said plainly that it had not clicked through it in a browser. [scripts/plan-file-check.mjs](scripts/plan-file-check.mjs) does that now, at three screen widths: save from one browser, open in another, keep a plan, replace a plan, and refuse three kinds of bad file. The only edit afterwards was to the error messages.

## The review that found nothing

By job five the project had a ban comparison, a rehearsal mode, saved plans and a paired study that Junie had never seen. The same prompt style that found five bugs in the first version found none in the second. It wrote its own scripts to look for a champion suggested twice in one series and for games on the same date that could leak into each other. I'm counting that as a check that passed. It isn't proof that no bugs are left.

## What worked

**Asking for concrete failures.** The review prompt wanted a file, a line, an example and a confidence level for each finding. Junie answered by running its own scripts against the data, so every item came with something I could check.

**Telling it what not to touch.** Each prompt named the files that were off limits. In six jobs it never edited one.

**Telling it to leave a failing test alone.** The prompts said to report a bug and not write around it, so a green run means something.

## What I had to fix

Junie's brief used long dashes and printed 0% for a player with no games on record. Both were small edits. Its error messages for a bad plan file told the coach what to do without saying what was wrong, so I rewrote the three sentences. In the test run it also searched for files that did not exist yet before getting going, which cost a few seconds.
