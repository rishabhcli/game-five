import { interval } from './score.mjs';

// Both calls are made before any ban. Only then do we inspect the actual draft.
export function observe({ series, n, them, us, board, contested }) {
  if (!board?.champion || !contested) throw new Error('Two complete opening calls required');
  const classify = champion => {
    if (them.bans.includes(champion) || us.bans.includes(champion)) return 'banned';
    if (them.comp.includes(champion)) return 'them';
    if (us.comp.includes(champion)) return 'us';
    return 'unused';
  };
  return {
    series, n, agree:board.champion === contested,
    board:classify(board.champion), contested:classify(contested),
    onTarget:them.comp[board.role] === board.champion,
  };
}

// Each observation is one team's view. The estimand is per view, not per series.
// Bootstrap whole series, combining all of their games and both perspectives.
function shared(rows) {
  const bySeries = new Map();
  let boardOnly = 0, contestedOnly = 0, both = 0, neither = 0, boardUs = 0, contestedUs = 0;
  for (const row of rows) {
    const b = Number(row.board === 'them'), c = Number(row.contested === 'them');
    if (b && c) both++;
    else if (b) boardOnly++;
    else if (c) contestedOnly++;
    else neither++;
    const u = Number(row.board === 'us'), v = Number(row.contested === 'us');
    boardUs += u; contestedUs += v;
    const group = bySeries.get(row.series) ?? { n:0, delta:0, net:0 };
    group.n++; group.delta += b - c; group.net += b - u - c + v;
    bySeries.set(row.series,group);
  }
  const groups = [...bySeries.values()];
  const n = rows.length;
  const rate = x => n ? +(x/n).toFixed(5) : null;
  return { n, series:groups.length, boardOnly, contestedOnly, both, neither, boardUs, contestedUs,
    gap:rate(boardOnly-contestedOnly), ci95:interval(groups),
    netGap:rate(boardOnly-contestedOnly-boardUs+contestedUs),
    netCi95:interval(groups.map(({n,net}) => ({n,delta:net}))) };
}

export function paired(rows) {
  const open = rows.filter(r => r.board !== 'banned' && r.contested !== 'banned');
  const agreed = rows.filter(r => r.agree);
  return { views:rows.length, series:new Set(rows.map(r => r.series)).size,
    agree:agreed.length, agreeOpen:agreed.filter(r => r.board !== 'banned').length,
    bothBanned:rows.filter(r => r.board === 'banned' && r.contested === 'banned').length,
    boardBannedOnly:rows.filter(r => r.board === 'banned' && r.contested !== 'banned').length,
    contestedBannedOnly:rows.filter(r => r.board !== 'banned' && r.contested === 'banned').length,
    shared:shared(open), different:shared(open.filter(r => !r.agree)) };
}

export function marginal(rows, key) {
  const open = rows.filter(r => r[key] !== 'banned');
  return { open:open.length, picked:open.filter(r => r[key] === 'them').length,
    banned:rows.length-open.length, onTarget:key === 'board' ? open.filter(r => r.onTarget).length : 0 };
}
