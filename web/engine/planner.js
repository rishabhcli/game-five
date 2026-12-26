import { ROLES } from './dataset.js';

/**
 * Win value of comfort, from scripts/win-study.mjs, controlling for team rating and side.
 * One unit is the team's mean ln(1 + recent games on the champion picked).
 * Replays of 2026 series use the value fitted on 2025 alone, so a replay never leans on its own result.
 */
export const COMFORT = { replay: 0.348, plan: 0.277 };
/** Near an even game, one logit is worth about 25 points of win rate. */
const toPoints = (logit) => logit * 25;
const comfortOf = (own) => Math.log1p(own);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

const expectedComfort = (dist) => dist.reduce((sum, d) => sum + d.p * comfortOf(d.own), 0);
// Removing one option reweights every remaining option by the same factor.
export function comfortDrop(dist, champion, expected = expectedComfort(dist)) {
  const cut = dist.find(d => d.champion === champion);
  if (!cut) return 0;
  if (cut.p >= 1) return expected;
  return cut.p * (comfortOf(cut.own) - expected) / (1 - cut.p);
}

/** One prediction table per player. `excluded` is everything already used or banned. */
export function lineupForecast(model, roster, context) {
  return roster.map((player, role) => ({ player, role, dist: model.distribution(player, role, context) }));
}

/** Same known pool for entering the draft and inspecting a hypothetical ban. */
export function openChampions(model, excluded = new Set()) {
  return [...new Set(model.champions.flatMap(role=>[...role]))].filter(c=>!excluded.has(c)).sort();
}

/**
 * Ranks bans by what they take from the opponent, minus what they take from us, since a banned champion is gone for both.
 * `cost` is in points of win rate and only covers comfort. It says nothing about how strong the champion is this patch.
 */
export function evaluateBans(model, theirs, ours, context, { limit = 12, lockedThem = [], lockedUs = [], comfort = COMFORT.replay } = {}) {
  // A player who has already picked can no longer lose anything to a ban.
  const settle = (lineup, locked) => lineup.map((l) => (locked[l.role] ? { ...l, dist: [] } : l));
  const them = settle(lineupForecast(model, theirs, context), lockedThem);
  const us = settle(lineupForecast(model, ours, context), lockedUs);
  const baseline = new Map([...them, ...us].map(({dist}) => [dist, expectedComfort(dist)]));
  const drop = (lineup, champion) => mean(lineup.map(({dist}) => comfortDrop(dist,champion,baseline.get(dist))));
  const pickedBy = (lineup, champion) => 1 - lineup.reduce((q, { dist }) => q * (1 - (dist.find((d) => d.champion === champion)?.p ?? 0)), 1);
  const names = new Set(them.flatMap(({ dist }) => dist.slice(0, 10).map((d) => d.champion)));
  const holder = (lineup, champion) => {
    let best = null;
    for (const line of lineup) {
      const hit = line.dist.find(d => d.champion === champion);
      if (hit && (!best || hit.p > best.p)) best = { ...line, p:hit.p };
    }
    return best;
  };
  const score = (champion, target) => {
    const theirDrop = toPoints(comfort * drop(them, champion));
    const ourDrop = toPoints(comfort * drop(us, champion));
    return {
      champion, player:target?.player, role:target?.role,
      chance:pickedBy(them,champion), ourChance:pickedBy(us,champion),
      theirDrop, ourDrop, cost:theirDrop-ourDrop,
      record:target ? model.record(target.player,target.role,champion,365,context.date) : null,
    };
  };
  // A coach can inspect a legal choice outside the model's shortlist. It never changes the ranking.
  const inspect = champion => {
    if (!champion || context.excluded?.has(champion)) return null;
    const target = holder(them,champion), own = holder(us,champion);
    // A legal ban can affect neither side once the relevant roles are locked.
    if (!target && !own && !model.champions.some(role=>role.has(champion))) return null;
    return { ...score(champion,target), target, own };
  };
  const rows = [...names].map(champion => score(champion,holder(them,champion)));
  const board = rows.sort((a,b) => b.cost - a.cost || b.chance - a.chance).slice(0,limit);
  const options = () => openChampions(model,context.excluded);
  return { board, inspect, options, candidates:names };
}

export function banBoard(...args) {
  return evaluateBans(...args).board;
}

/** Small seeded generator, so the same board always gives the same forecast. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const draw = (dist, rand, taken) => {
  let sum = 0;
  for (const d of dist) if (!taken.has(d.champion)) sum += d.p;
  let u = rand() * sum;
  let last = null;
  for (const d of dist) {
    if (taken.has(d.champion)) continue;
    last = d;
    u -= d.p;
    if (u <= 0) return d;
  }
  return last;
};

/**
 * Plays the rest of the series forward many times. Each game both teams draw champions from their forecasts,
 * no champion twice, and everything drawn is gone from the next game on.
 * Returns, for each opposing player and game, what they are likely to be on and how much of their recent pool is left
 * (null when the player has no games on record).
 */
export function seriesForecast(model, theirs, ours, { date, league, from, bestOf, used, bans = [], locks = [[], []] }, { runs = 400, seed = 5 } = {}) {
  const games = Array.from({ length: bestOf - from + 1 }, (_, i) => from + i);
  const dists = games.map((n) => [theirs, ours].map((roster) => roster.map((player, role) => model.distribution(player, role, { date, league, n, excluded: new Set(used) }))));
  const rand = seeded(seed);
  const fixed = locks.flat().filter(Boolean);
  const known = theirs.map((player, role) => model.shareOn(player, role, []) !== null);
  const cells = theirs.map(() => games.map(() => ({ left: 0, picks: new Map() })));
  const order = ROLES.map((_, r) => r);
  for (let run = 0; run < runs; run++) {
    const gone = new Set(used);
    games.forEach((n, gi) => {
      theirs.forEach((player, role) => { if (known[role]) cells[role][gi].left += 1 - model.shareOn(player, role, gone); });
      const taken = new Set(gone);
      if (gi === 0) {
        for (const b of bans) taken.add(b);
        for (const c of fixed) { taken.add(c); gone.add(c); }
      }
      for (let i = 4; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (const role of order) for (const team of rand() < 0.5 ? [0, 1] : [1, 0]) {
        const lock = gi === 0 && locks[team][role];
        const pick = lock ? {champion:lock} : draw(dists[gi][team][role], rand, taken);
        if (!pick) continue;
        taken.add(pick.champion);
        gone.add(pick.champion);
        if (team === 0) { const m = cells[role][gi].picks; m.set(pick.champion, (m.get(pick.champion) ?? 0) + 1); }
      }
    });
  }
  return theirs.map((player, role) => ({
    player, role,
    games: games.map((n, gi) => ({
      n, left: known[role] ? cells[role][gi].left / runs : null,
      picks: [...cells[role][gi].picks].map(([champion, k]) => ({ champion, p: k / runs })).sort((a, b) => b.p - a.p).slice(0, 5),
    })),
  }));
}

/** How a team's draft changes with series depth. Counts only, so a coach can judge the sample. */
export function draftShifts(games, team, { since = '0000', until = '9999' } = {}) {
  const mine = games.filter((g) => g.fearless && g.date >= since && g.date < until && (g.first.team === team || g.second.team === team));
  const bucket = (n) => (n === 1 ? 'Game 1' : n === 2 ? 'Game 2' : 'Games 3-5');
  const out = Object.fromEntries(['Game 1', 'Game 2', 'Games 3-5'].map((k) => [k, { games: 0, wins: 0, champions: new Set(), picks: new Map(), bans: new Map(), firstRole: new Map() }]));
  const bump = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const g of mine) {
    const b = out[bucket(g.n)];
    const side = g.first.team === team ? g.first : g.second;
    b.games++;
    if (g.winner === team) b.wins++;
    side.comp.forEach((c) => { b.champions.add(c); bump(b.picks, c); });
    side.bans.filter(Boolean).forEach((c) => bump(b.bans, c));
    const role = side.comp.indexOf(side.picks[0]);
    if (role >= 0) bump(b.firstRole, ROLES[role]);
  }
  const top = (m, k) => [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(b[0])).slice(0, k).map(([name, count]) => ({ name, count }));
  return Object.entries(out).map(([label, b]) => ({ label, games: b.games, wins: b.wins, unique: b.champions.size, picks: top(b.picks, 6), bans: top(b.bans, 6), firstRole: top(b.firstRole, 5) }));
}
