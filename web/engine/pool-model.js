import { ROLES, dayNumber } from './dataset.js';

/** Counts that fade with age. Everything in one table shares a half-life, so one scale factor covers all keys. */
class FadingCounts {
  constructor(halfLife) { this.halfLife = halfLife; this.day = null; this.scale = 1; this.raw = new Map(); this.rawTotal = 0; }
  fadeTo(day) { return this.day === null ? 1 : 2 ** (-Math.max(0, day - this.day) / this.halfLife); }
  add(key, day) {
    // Instead of shrinking every old count, grow the weight of new ones.
    this.scale /= this.fadeTo(day);
    this.day = this.day === null ? day : Math.max(this.day, day);
    this.raw.set(key, (this.raw.get(key) ?? 0) + this.scale);
    this.rawTotal += this.scale;
    if (this.scale > 1e12) { for (const [k, v] of this.raw) this.raw.set(k, v / this.scale); this.rawTotal /= this.scale; this.scale = 1; }
  }
  /** Faded count as of `day`. */
  count(key, day) { return ((this.raw.get(key) ?? 0) / this.scale) * this.fadeTo(day); }
  share(key) { return this.rawTotal ? (this.raw.get(key) ?? 0) / this.rawTotal : 0; }
}

export const FEATURES = ['roleMeta', 'leagueMeta', 'recentPool', 'yearPool', 'recentPoolLate', 'roleMetaLate', 'presence'];
export const OPEN_FEATURES = [...FEATURES, 'patchMeta', 'banShare'];
export const HALF_LIFE = { roleMeta: 7, leagueMeta: 21, recentPool: 30, yearPool: 180, presence: 10 };

const lg = (x, floor) => Math.log(x + floor);
const upsert = (map, key, make) => { let v = map.get(key); if (!v) { v = make(); map.set(key, v); } return v; };

/**
 * Which champion will this player lock in, given what the series has already used up?
 * A softmax over every champion still legal, scored on what the role is playing now (worldwide and in the league),
 * what the player has played lately and over the year, and how deep into the series we are.
 */
export class PoolModel {
  /** @param {number[]} weights one per FEATURES entry, fitted by scripts/fit.mjs */
  constructor(weights = null) {
    this.weights = weights;
    this.recent = new Map();
    this.year = new Map();
    this.log = new Map();
    this.league = new Map();
    this.meta = ROLES.map(() => new FadingCounts(HALF_LIFE.roleMeta));
    this.byPatch = new Map();
    this.banCounts = new FadingCounts(HALF_LIFE.presence);
    this.presence = new FadingCounts(HALF_LIFE.presence);
    this.champions = ROLES.map(() => new Set());
    this.latest = null;
  }

  ingest(game) {
    const day = dayNumber(game.date);
    this.latest = game.date;
    this.lastPatch = game.patch;
    for (const side of [game.first, game.second]) {
      const against = (side === game.first ? game.second : game.first).team;
      for (const ban of side.bans) if (ban) { this.presence.add(ban, day); this.banCounts.add(ban, day); }
      side.comp.forEach((champion, role) => {
        const k = `${side.players[role]}|${role}`;
        upsert(this.recent, k, () => new FadingCounts(HALF_LIFE.recentPool)).add(champion, day);
        upsert(this.year, k, () => new FadingCounts(HALF_LIFE.yearPool)).add(champion, day);
        upsert(this.log, k, () => []).push({ champion, date: game.date, n: game.n, event: game.event, against, won: game.winner === side.team });
        upsert(this.league, `${game.league}|${role}`, () => new FadingCounts(HALF_LIFE.leagueMeta)).add(champion, day);
        if (game.patch) upsert(this.byPatch, game.patch + '|' + role, () => new FadingCounts(14)).add(champion, day);
        this.meta[role].add(champion, day);
        this.presence.add(champion, day);
        this.champions[role].add(champion);
      });
    }
  }

  /** Feature rows for every legal champion. */
  candidates(player, role, { date, league, n = 1, excluded = new Set(), patch = this.lastPatch, opening = this.weights?.length === OPEN_FEATURES.length }) {
    const day = dayNumber(date);
    const k = `${player}|${role}`;
    const recent = this.recent.get(k);
    const year = this.year.get(k);
    const leagueMeta = this.league.get(`${league}|${role}`);
    const late = (Math.min(n, 5) - 1) / 4;
    const onPatch = patch ? this.byPatch.get(patch + '|' + role) : null;
    const rows = [];
    for (const champion of this.champions[role]) {
      if (excluded.has(champion)) continue;
      const roleMeta = lg(this.meta[role].share(champion), 0.002);
      const own = recent ? recent.count(champion, day) : 0;
      const recentPool = lg(own, 0.25);
      rows.push({
        champion, own,
        x: [roleMeta, lg(leagueMeta ? leagueMeta.share(champion) : 0, 0.004), recentPool, lg(year ? year.count(champion, day) : 0, 0.5),
          recentPool * late, roleMeta * late, lg(this.presence.share(champion), 0.001),
          ...(opening ? [lg(onPatch?.share(champion) ?? 0, 0.004), lg(this.banCounts.share(champion), 0.001)] : [])],
      });
    }
    return rows;
  }

  /** @returns {{champion: string, p: number, own: number}[]} most likely first */
  distribution(player, role, context) {
    const rows = this.candidates(player, role, context);
    let top = -Infinity;
    for (const r of rows) { r.s = r.x.reduce((acc, v, i) => acc + v * this.weights[i], 0); if (r.s > top) top = r.s; }
    let sum = 0;
    for (const r of rows) { r.p = Math.exp(r.s - top); sum += r.p; }
    return rows.map(({ champion, own, p }) => ({ champion, own, p: p / sum })).sort((a, b) => b.p - a.p || a.champion.localeCompare(b.champion));
  }

  /** Share of a player's recent games that sits on the given champions. */
  shareOn(player, role, champions) {
    const table = this.recent.get(`${player}|${role}`);
    if (!table?.rawTotal) return null;
    let sum = 0;
    for (const c of champions) sum += table.share(c);
    return sum;
  }

  /** The board and the evidence list must use exactly the same games. The caller
   * has already stopped ingestion before the current replay timestamp. */
  appearances(player, role, champion = null, sinceDays = 365, asOf = this.latest) {
    if (!asOf) return [];
    const from = dayNumber(asOf) - sinceDays;
    const log = this.log.get(`${player}|${role}`) ?? [];
    return log.filter(g => (!champion || g.champion === champion) &&
      dayNumber(g.date) >= from && g.date.slice(0,asOf.length) <= asOf);
  }

  record(player, role, champion = null, sinceDays = 365, asOf = this.latest) {
    const games = this.appearances(player,role,champion,sinceDays,asOf);
    return { games: games.length, wins: games.filter((g) => g.won).length };
  }
}
