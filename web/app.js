import { unpack, shortName, ROLES, dayNumber } from './engine/dataset.js';
import { started, loadTab, saveTab } from './engine/tab-plan.js';
import { openPlanFile, planFile } from './engine/plan-file.js';
import { seriesIndex } from './engine/series.js';
import { PoolModel } from './engine/pool-model.js';
import { WEIGHTS } from './engine/opening.js';
import { COMFORT, banBoard, evaluateBans, openChampions, seriesForecast, draftShifts, lineupForecast } from './engine/planner.js';
import { alternative, grade, mostContested, outcome, previousBans, banGroups, outsideReason } from './engine/decision.js';
import { showComparison, comparisonBrief } from './compare.js';
import { draftBrief } from './engine/brief.js';
import { banStudy } from './ban-study.js';
import { SEQUENCE, emptyGame, fromHistory, usedBefore, picksOf, bansOf, assignRoles, nextSlot, resolveEntry, bounded, undoEntry } from './engine/board.js';

const $ = (id) => document.getElementById(id);
/** Tiny element builder: h('div.row', {onclick}, ...children). Text is always escaped by the DOM. */
function h(tag, props, ...kids) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name);
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'value' || k === 'disabled' || k === 'checked' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
const pct = (x) => x > 0 && x < .005 ? '<1%' : `${Math.round(x * 100)}%`;
const day = (d) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** Weights were fitted on 2025, so only later series can be replayed without the model having seen them. */
const REPLAY_FROM = '2026-01-01';
const DEFAULT_SERIES = { us: 'Cloud9', them: 'Karmine Corp', date: '2026-10-15' };
let games = [];
let champions = new Set();
let backtest = null;
let reportLoading = false;
let showBanStudy;
let catalog;
let tabSaved = true;
let restorePending = false;
let planFileError = '';
const savedModes = new Map();
const state = { mode: 'replay', us: 'Cloud9', them: 'Karmine Corp', seriesId: null, game: 0, step: 0, view: 'them', bestOf: 5, plan: [], entry: null };
let model = null;
let modelKey = '';
let ingested = 0;

const inSeries = () => catalog.records.get(state.seriesId);
const seriesOf = team => catalog.teams.get(team) ?? [];

/** Builds the model from every game before the cut-off, so a replay never sees its own future. */
function modelAt(cut) {
  if (modelKey === cut) return model;
  if (!model || cut < modelKey) {
    model = new PoolModel(WEIGHTS);
    ingested = 0;
  }
  while (ingested < games.length && games[ingested].date < cut) model.ingest(games[ingested++]);
  modelKey = cut;
  return model;
}
const lastSide = (team, cut) => {
  for (let i = games.length - 1; i >= 0; i--) {
    const g = games[i];
    if (g.date >= cut) continue;
    if (g.first.team === team) return { players: g.first.players, league: g.league, date: g.date };
    if (g.second.team === team) return { players: g.second.players, league: g.league, date: g.date };
  }
  return null;
};

/** Everything the screen needs for the selected game. */
function situation() {
  const replay = state.mode === 'replay';
  const history = replay ? inSeries() : [];
  const board = replay ? history.map((g, i) => (i < state.game ? fromHistory(g, state.us) : fromHistory(g, state.us, i === state.game ? state.step : 0))) : state.plan;
  const drill = replay && !!state.drill;
  if (drill) board[state.game] = state.drill.game;
  const current = board[state.game];
  const record = history[state.game];
  const cut = replay ? record.date : '9999';
  const m = modelAt(cut);
  if (replay) m.lastPatch = record.patch;
  const side = (team) => (record ? (record.first.team === team ? record.first : record.second).players : lastSide(team, cut).players);
  const them = side(state.them);
  const us = side(state.us);
  const date = replay ? record.date : m.latest;
  const league = replay ? record.league : lastSide(state.them, cut).league;
  const used = usedBefore(board, state.game);
  const bans = bansOf(current);
  const excluded = new Set([...used.keys(), ...bans, ...picksOf(current)]);
  const roleShare = (c, r) => m.meta[r].share(c);
  const locked = replay && !drill && state.step === SEQUENCE.length
    ? { them: (record.first.team === state.them ? record.first : record.second).comp.map((c) => (current.them.picks.includes(c) ? c : null)), us: (record.first.team === state.us ? record.first : record.second).comp.map((c) => (current.us.picks.includes(c) ? c : null)) }
    : { them: assignRoles(current.them.picks, roleShare), us: assignRoles(current.us.picks, roleShare) };
  const bestOf = replay ? (Math.max(...history.map((g) => (g.winner === state.us ? 1 : 0)).reduce((a, w) => [a[0] + w, a[1] + 1 - w], [0, 0])) * 2 - 1) : state.bestOf;
  return { replay, drill, history, board, current, record, m, them, us, date, league, used, bans, excluded, locked, bestOf, n: state.game + 1 };
}

// ---------- series log ----------
function draftLine(label, picks, bans, active) {
  return h('div.draft-line', null,
    h('span.who', null, label),
    h('span.picks', null, picks.map((c) => h(`span.pick${c ? '' : '.empty'}`, null, c ?? (active ? '' : ' ')))),
    h('span.bans', null, h('span.ban-label', null, 'Bans '), bans.filter(Boolean).join(', ') || 'none yet'));
}
function seriesLog(s) {
  const count = Math.max(s.board.length, s.bestOf);
  // The game being drafted goes on top, then played games newest first, then what is still to come.
  const played = Array.from({ length: state.game }, (_, i) => state.game - 1 - i);
  const later = Array.from({ length: count - state.game - 1 }, (_, i) => state.game + 1 + i);
  return h('section.log', { 'aria-label': 'Series so far' },
    h('div.head', null, h('h2', null, 'Series'), h('span.note', null, `${s.used.size} champions gone`)),
    !s.replay ? h('p.note',{id:'tab-status'},planNote()) : null,
    h('ol', null, [state.game, ...played, ...later].map((i) => {
      const g = s.board[i];
      const open = i === state.game;
      const known = g && i < state.game;
      const won = known && g.winner ? (g.winner === 'us' ? state.us : state.them) : null;
      return h(`li${open ? '.open' : ''}${!g || i > state.game ? '.later' : ''}`, null,
        h('button.game-head', { id:'game-'+i, onclick: () => { state.game = i; state.step = 0; state.compare=null; render({keepFocus:'game-'+i}); }, disabled: !g || s.drill, 'aria-current': open ? 'step' : null },
          h('span.game-no', null, `Game ${i + 1}`),
          h('span.note', null, open ? (s.drill ? 'rehearsal' : s.replay ? stepLabel(state.step) : 'drafting') : won ? `won by ${won}` : known ? 'played' : g ? '' : s.replay ? 'not needed' : 'to come')),
        open ? (s.replay && !s.drill ? replayControls(s) : entryControls(s)) : null,
        (known || open) && g ? [draftLine(state.them, g.them.picks, g.them.bans, open), draftLine(state.us, g.us.picks, g.us.bans, open)] : null);
    })));
}
/** Spoken summary after each change, for screen readers. */
function statusLine(s) {
  if (s.replay && !s.drill && state.step >= SEQUENCE.length) return `Game ${s.n}, draft complete. ${s.current.winner === 'us' ? state.us : state.them} won.`;
  const slot = nextSlot(s.current);
  return `Game ${s.n}, ${s.replay && !s.drill ? stepLabel(state.step) : slot ? `next is ${slot.side === 'us' ? state.us : state.them} ${slot.kind === 'bans' ? 'ban' : 'pick'} ${slot.slot + 1}` : 'draft complete'}.`;
}
const stepLabel = (step) => (step === 0 ? 'before the draft' : step >= SEQUENCE.length ? 'draft complete' : step <= 6 ? `ban ${step} of 6` : step <= 12 ? `pick ${step - 6} of 10` : step <= 16 ? `ban ${step - 6} of 10` : `pick ${step - 10} of 10`);

function rehearse(s) {
  // Keep the cutoff and the actual replay step. Only edit a copy of the visible prefix.
  state.drill={game:structuredClone(s.current),compare:state.compare,pair:state.pair,view:state.view};
  render({keepFocus:'entry'});
}
function leaveRehearsal() {
  const {compare,pair,view}=state.drill;
  Object.assign(state,{drill:null,compare,pair,view});
  restorePending=true;
  render({keepFocus:'try-line'});
}
function replayControls(s) {
  const go = (step, id) => { state.step = Math.max(0, Math.min(SEQUENCE.length, step)); render({ keepFocus: id }); };
  const last = state.game === s.board.length - 1;
  return h('div.controls', null,
    h('input', { type: 'range', min: 0, max: SEQUENCE.length, value: state.step, id: 'step', 'aria-label': 'Draft step', 'aria-valuetext': stepLabel(state.step), oninput:e=>e.target.setAttribute('aria-valuetext',stepLabel(+e.target.value)), onchange: (e) => { state.step = Number(e.target.value); render({ keepFocus: 'step' }); } }),
    h('div.buttons', null,
      h('button', { id: 'step-back', onclick: () => go(state.step - 1, 'step-back'), disabled: state.step === 0, 'aria-label': 'Back one draft step' }, 'Back'),
      h('button', { id: 'next-step', onclick: () => (state.step >= SEQUENCE.length && !last ? (state.game++, state.step = 0, state.compare=null, render({ keepFocus: 'next-step' })) : go(state.step + 1, 'next-step')), disabled: last && state.step >= SEQUENCE.length },
        state.step >= SEQUENCE.length && !last ? `Go to game ${state.game + 2}` : 'Next step'),
      h('button', { id: 'step-end', onclick: () => go(SEQUENCE.length, 'next-step'), disabled: state.step >= SEQUENCE.length }, 'Show result')),
    state.step < SEQUENCE.length ? h('button',{id:'try-line',onclick:()=>rehearse(s)},'Rehearse from here') : null,
    state.step >= SEQUENCE.length ? h('p.result', null, `${s.current.winner === 'us' ? state.us : state.them} won game ${s.n}.`) : null);
}

function entryControls(s) {
  if (s.current.winner) return h('div.controls', null,
    h('p.result',{role:'status'},(s.current.winner === 'us' ? state.us : state.them)+' won game '+s.n+'.'),
    state.game === state.plan.length-1 ? h('button',{onclick:()=>{s.current.winner=null;render();}},'Edit result') :
      h('button',{onclick:()=>{state.game=state.plan.length-1; render({keepFocus:'entry'});}},'Return to latest game'));
  const slot = nextSlot(s.current);
  const legal = openChampions(s.m,s.excluded);
  const put = (value) => { s.current[slot.side][slot.kind][slot.slot] = value; render({ keepFocus: nextSlot(s.current) ? 'entry' : s.drill ? 'undo-line' : 'win-us' }); };
  const submit = (e) => {
    e.preventDefault();
    const {champion,error} = resolveEntry($('entry').value, legal, s.used, s.excluded);
    if (champion) return put(champion);
    $('entry-note').textContent = error;
    $('entry').setAttribute('aria-invalid','true');
    $('entry').focus();
  };
  const floor=s.drill ? state.step : 0;
  const undo = () => {
    if (undoEntry(s.current,floor)) render({keepFocus:'entry'});
  };
  const finish = (winner) => {
    s.current.winner = winner;
    if (state.game < state.plan.length - 1) return render();
    const wins = state.plan.reduce((a, g) => { if (g.winner) a[g.winner]++; return a; }, { us: 0, them: 0 });
    if (Math.max(wins.us, wins.them) * 2 > state.bestOf || state.plan.length >= state.bestOf) return render();
    state.plan.push(emptyGame(!s.current.usFirst)); state.game = state.plan.length - 1; state.compare=null; render({ keepFocus: 'entry' });
  };
  const started = [s.current.us, s.current.them].some((t) => [...t.bans, ...t.picks].some((c) => c !== null));
  const whose = slot && (slot.side === 'us' ? state.us : state.them);
  return h('div.controls', null,
    s.drill ? h('p.note',{id:'practice-note'},'Rehearsal from action '+state.step+' of 20. Earlier actions stay fixed. Returning discards this line.') : null,
    !s.drill && !started ? h('label.check', null, h('input', { id:'first-pick', type: 'checkbox', checked: s.current.usFirst, onchange: (e) => { s.current.usFirst = e.target.checked; render({keepFocus:'first-pick'}); } }), `${state.us} has first pick`) : null,
    slot ? h('form', { onsubmit: submit },
      h('label', { for: 'entry' }, `${whose}, ${slot.kind === 'bans' ? 'ban' : 'pick'} ${slot.slot + 1}`),
      h('input', { id: 'entry', 'aria-describedby':'entry-note', list: 'legal', autocomplete: 'off', placeholder: 'Champion name', spellcheck: 'false' }),
      h('datalist', { id: 'legal' }, legal.map((c) => h('option', { value: c }))),
      h('div.buttons', null, h('button', { type: 'submit' }, 'Add'), slot.kind === 'bans' ? h('button', { type: 'button', onclick: () => put('') }, 'No ban') : null, h('button', { type: 'button', onclick: undo, disabled: slot.index <= floor }, 'Undo')),
      h('p.note', { id: 'entry-note', role: 'status' }, '')) : null,
    !slot && s.drill ? [h('p.result',null,'Practice draft complete. No match result is assumed.'),
      h('button',{id:'undo-line',onclick:undo},'Undo last pick')] : null,
    s.drill ? h('button',{id:'leave-line',onclick:leaveRehearsal},'Return to replay') : null,
    !slot && !s.drill ? h('div.buttons', null, h('button', { id:'win-us', onclick: () => finish('us') }, state.us+' won'), h('button', { onclick: () => finish('them') }, state.them+' won'), h('button',{onclick:undo},'Undo')) : null);
}

// ---------- pools ----------
function poolStrip(s, player, role) {
  const table = s.m.recent.get(`${player}|${role}`);
  if (!table) return h('p.note', null, 'No games on record in this role.');
  const all = [...table.raw.keys()].map((c) => ({ c, share: table.share(c) })).sort((a, b) => b.share - a.share);
  const shown = all.filter((x) => x.share >= 0.025).slice(0, 14);
  const rest = 1 - shown.reduce((a, x) => a + x.share, 0);
  const inGame = new Set(picksOf(s.current));
  return h('div.strip', null, shown.map(({ c, share }) => {
    const game = s.used.get(c) ?? (inGame.has(c) ? s.n : null);
    const banned = s.bans.includes(c);
    const status = game ? `gone, game ${game}` : banned ? 'banned this game' : 'open';
    return h(`button.cell${game ? '.gone' : banned ? '.banned' : ''}`, { style: { '--w': share.toFixed(3) }, onclick: () => showEvidence(s, player, role, c, state.view), title: `${c}: ${pct(share)} of recent games, ${status}` },
      h('span.name', null, c), h('span.tag', null, game ? `G${game}` : banned ? 'ban' : pct(share)),
      h('span.sr', null, game || banned ? `, ${status}, ${pct(share)} of recent games` : ', of recent games, open'));
  }), rest > 0.02 ? h('span.cell.rest', { style: { '--w': rest.toFixed(3) } }, h('span.name', null, 'other'), h('span.tag', null, pct(rest))) : null);
}

function remaining(s, theirs) {
  const roster = theirs ? s.them : s.us;
  // The last game has no future draws. Its opening pool is known exactly.
  if (s.n >= s.bestOf) return roster.map((player,role) => {
    const used = s.m.shareOn(player,role,s.used.keys());
    return {player,role,games:[{n:s.n,left:used === null ? null : 1-used}]};
  });
  const locks = theirs ? [s.locked.them,s.locked.us] : [s.locked.us,s.locked.them];
  return seriesForecast(s.m, roster, theirs ? s.us : s.them, { date:s.date, league:s.league, from:s.n, bestOf:s.bestOf, used:[...s.used.keys()], bans:s.bans, locks });
}
function pools(s) {
  const theirs = state.view === 'them';
  const roster = theirs ? s.them : s.us;
  const locked = theirs ? s.locked.them : s.locked.us;
  const forecast = remaining(s, theirs);
  const live = lineupForecast(s.m, roster, { date: s.date, league: s.league, n: s.n, excluded: s.excluded });
  const before = locked.some(Boolean) && lineupForecast(s.m, roster, { date: s.date, league: s.league, n: s.n, excluded: new Set(s.used.keys()) });
  return h('section.pools', { 'aria-label': 'Champion pools' },
    h('div.head', null, h('h2', null, 'Champion pools'),
      h('div.tabs.small', { role: 'tablist', 'aria-label': 'Whose pools' }, [['them', state.them], ['us', state.us]].map(([v, label]) =>
        h('button', { id:'pool-'+v, role: 'tab', 'aria-selected': state.view === v ? 'true' : 'false', onclick: () => { state.view = v; render({keepFocus:'pool-'+v}); } }, label))),
      h('span.note', null, 'G1 to G5 show the share of each player’s recent pool left at the start of that game. A crossed-out pick is gone for both teams.')),
    roster.map((player, role) => {
      const f = forecast[role];
      const pick = locked[role];
      const rank = pick ? before[role].dist.findIndex((d) => d.champion === pick) : -1;
      const total = s.m.record(player, role, null, 365, s.date).games;
      return h('article.player', null,
        h('header', null, h('h3', null, shortName(player)), h('span.note', null, `${ROLES[role]}, ${total} games in the last year`)),
        h('div.left', { role:'group', 'aria-label': 'Share of recent pool still open' }, f.games.map((g) => h('span', { 'aria-label':`Game ${g.n}: ${g.left === null ? 'unknown' : pct(g.left)} open`, role:'img', title: `Expected share of the recent pool still open going into game ${g.n}` }, h('b', null, g.left === null ? '?' : pct(g.left)), h('small', null, `G${g.n}`)))),
        poolStrip(s, player, role),
        pick
          ? h('p.likely.locked', null, h('b', null, `Picked ${pick}. `), rank < 0 ? 'Not on the list before the draft.' : `Number ${rank + 1} on the list before the draft, at ${pct(before[role].dist[rank].p)}.`)
          : h('p.likely', null, h('span.note', null, 'Likely now '), live[role].dist.slice(0, 5).map((d) => h('button.odds', { onclick: () => showEvidence(s, player, role, d.champion, state.view) }, `${d.champion} `, h('b', null, pct(d.p))))));
    }));
}

// ---------- bans ----------
function rankBans(s) {
  s.bansDone = (s.replay && !s.drill ? state.step : nextSlot(s.current)?.index ?? SEQUENCE.length) >= 16;
  if (s.bansDone) return [];
  s.analysis = evaluateBans(s.m,s.them,s.us,{date:s.date,league:s.league,n:s.n,excluded:s.excluded},
    {limit:8,lockedThem:s.locked.them,lockedUs:s.locked.us,comfort:s.replay ? COMFORT.replay : COMFORT.plan});
  s.contested = mostContested(s.m,s.excluded);
  return s.analysis.board;
}

function compareBans(s,primary) {
  showComparison(h,$('ban-compare'),{analysis:s.analysis,primary,contested:s.contested,
    theirs:shortName(state.them),ours:shortName(state.us),pinned:state.pair,study:showBanStudy,
    firstPick:picksOf(s.current).length ? null : shortName(s.current.usFirst ? state.us : state.them),
    onPin:pair=>{
      state.pair=pair;
      if (!s.replay) rememberPlan();
      const button=$('compare-open');
      button.textContent=pair ? 'Edit brief comparison' : 'Compare bans';
      button.focus({preventScroll:true});
      $('status').textContent=pair ? 'Comparison added to Copy brief and Print sheet for this draft step.' : 'Comparison removed.';
    }});
}

function revealedCalls(s,ctx) {
  const excluded = new Set(s.used.keys());
  const first = banBoard(s.m,s.them,s.us,{...ctx,excluded},{limit:1})[0]?.champion;
  const contested = mostContested(s.m,excluded);
  const result = c=>outcome(s.current,c,shortName(state.us),shortName(state.them));
  if (!first || !contested) return null;
  return h('p.trade',{id:'ban-result'},first === contested ? 'Both calls: '+result(first)+'.' :
    'Comfort: '+result(first)+'. Most contested: '+result(contested)+'.');
}

function tryBan(s, champion) {
  if (!s.analysis?.inspect(champion)) return;
  state.compare = champion;
  if (!s.replay) rememberPlan();
  const next = decision(s); next.tabIndex = -1;
  $('decision').replaceWith(next);
  $('compare').focus();
  $('status').textContent = next.querySelector('.response').innerText;
}

function decision(s) {
  const head = h('div.matchup', null,
    h('p.kicker', null, `${s.drill ? 'Rehearsal' : 'Fearless'}  /  Game ${s.n}  /  ${s.used.size} champions gone`),
    h('h2', {id:'board-heading',tabindex:-1,'aria-label':shortName(state.us)+' versus '+shortName(state.them)}, shortName(state.us), h('span.vs',null,' vs '), shortName(state.them)),
    h('p.note', null, s.replay ? `${s.record.event} · ${day(s.date)}` : `Planning a best of ${s.bestOf} · ${day(s.date)} rosters`));
  const ctx = { date:s.date, league:s.league, n:s.n, excluded:s.excluded };
  const panel = (...children) => h('section.decision',{id:'decision','aria-label':'Draft decision'},head,...children);
  if (s.replay && !s.drill && state.step === SEQUENCE.length) {
    const opening = lineupForecast(s.m,s.them,{ ...ctx, excluded:new Set(s.used.keys()) });
    const {hits,rows} = grade(opening, s.locked.them);
    return panel(h('div.call',null,h('h2',null,`${hits} of 5 ${shortName(state.them)} picks made the opening top five`),
      h('p.ranks',null,rows.map(r => h(`span${r.hit ? '' : '.miss'}`, null, r.champion,' ',h('b',null,r.rank ? `#${r.rank}` : 'unseen')))),revealedCalls(s,ctx)),
      h('button.accent',{id:'rewind',onclick:()=>{state.step=0;render({keepFocus:'reveal'});}},'Replay draft'));
  }
  const target = s.analysis?.inspect(state.compare) ?? s.analysis?.inspect(s.boardRows[0]?.champion);
  const reveal = s.drill ? h('button.accent',{id:'exit-rehearsal',onclick:leaveRehearsal},'Back to replay') : s.replay ? h('button.accent',{id:'reveal', onclick:()=>{state.step=SEQUENCE.length;render({keepFocus:'rewind'});}},'Reveal picks') : null;
  if (!target) return panel(h('div.call',null,h('h2',null,s.bansDone ? 'Ban phase complete' : 'No ranked bans yet'),h('p',null,statusLine(s))), reveal);
  const {champion,player,role,record} = target;
  const counts = previousBans(s.board,state.game);
  const prior = counts.get(champion);
  const why = outsideReason(s.analysis,target);
  const groups = banGroups(s.analysis,counts);
  const alt = target.target && alternative(target.target.dist,champion);
  const choice = h('select', {id:'compare', 'aria-label':'Compare a ban', onchange:e=>tryBan(s,e.target.value)},
    groups.map(([label,names])=>h('optgroup',{label},names.map(c=>h('option',{value:c,selected:c===champion},c)))));
  const sample = record?.games ? `${record.wins}W ${record.games-record.wins}L in the past year` : 'No games in the past year';
  return panel(h('div.call',null,
    h('div.whatif',null,h('label',{for:'compare'},'What if we ban'),choice,h('span',null,'?'),
      groups.flatMap(([,list])=>list).length>1 ? h('button',{id:'compare-open',onclick:()=>compareBans(s,champion)},state.pair ? 'Edit brief comparison' : 'Compare bans') : null),
    h('p.response',{'aria-live':'polite'},target.target ? [shortName(player),' · ',ROLES[role],' · ',
      h('b',null,champion,' ',pct(target.target.p)),' for this player. ',
      alt ? h('span',null,'After a ban: ',h('b',null,alt.champion,' ',pct(alt.p)),'.') : 'No alternative on record.'] : 'No forecast in an open opponent role.'),
    h('p.trade',null,player ? h('button.link',{onclick:()=>showEvidence(s,player,role,champion)},sample) : null,
      `${player ? ' · ' : ''}Team pick chance: ${shortName(state.them)} ${pct(target.chance)}, ${shortName(state.us)} ${pct(target.ourChance)}.`),
    prior || why ? h('p.trade.ban-context',null,prior ? `${shortName(state.us)} banned ${champion} in ${prior} of ${state.game} earlier games. ` : '',why) : null),
    h('div.actions',null,reveal,h('button.method-link',{onclick:showMethod},'Opening accuracy')));
}

function bans(s) {
  const board = s.boardRows;
  const shifts = draftShifts(games, state.them, { since: `${Number(s.date.slice(0, 4)) - (s.date.slice(5, 7) < '03' ? 1 : 0)}-01-01`, until: s.replay ? s.history[0].date : '9999' });
  return h('section.bans', { 'aria-label': 'Bans' },
    h('div.head', null, h('h2', null, 'What a ban takes away'),
      h('button.link.study-link',{id:'open-study',onclick:showBanStudy},'Who picked the targets?')),
    board.length ? h('table.board', null,
      h('thead', null, h('tr', null, h('th', null, 'Ban'), h('th', null, 'Player'), h('th.num', { 'aria-label':'Opponent team pick chance' }, 'Team %'), h('th.num', { 'aria-label':'Player wins and losses in the past year' }, '1y W-L'), h('th.num', { title: 'Opponent comfort loss minus ours' }, 'Net pts'))),
      h('tbody', null, board.map((b) => h('tr', { onclick: () => showEvidence(s, b.player, b.role, b.champion) },
        h('td', null, h('button.link', null, b.champion)), h('td', null, shortName(b.player)), h('td.num', null, pct(b.chance)),
        h('td.num', null, `${b.record.wins}-${b.record.games - b.record.wins}`), h('td.num', null, b.cost.toFixed(2)))))) : h('p.note', null, s.bansDone ? 'All ban slots have passed.' : 'No opponent choices to rank.'),
    h('p.note', null, 'Team % covers any open role. W-L counts the named player’s games on this pick in the past year. Net points subtract our comfort loss from theirs.'),
    h('div.head', null, h('h2', null, `How ${state.them} drafts deeper in`)),
    h('div.shifts', null, shifts.map((b) => h('div', null,
      h('h3', null, b.label), h('p.note', null, b.games ? `${b.wins}-${b.games - b.wins}, ${b.unique} different champions` : 'no games'),
      b.games ? h('dl', null, h('dt', null, 'Picks'), h('dd', null, b.picks.slice(0, 4).map((p) => h('span', null, p.name, ' ', h('b', null, p.count)))), h('dt', null, 'Bans'), h('dd', null, b.bans.slice(0, 4).map((p) => h('span', null, p.name, ' ', h('b', null, p.count)))), h('dt', null, 'First pick'), h('dd', null, b.firstRole.slice(0, 2).map((p) => h('span', null, p.name, ' ', h('b', null, `${p.count}/${b.games}`))))) : null))));
}

// ---------- brief ----------
/** Plain text for the team chat. Always about the opponent, whichever pools are on screen. */
function briefText() {
  const s = situation();
  const context = { date: s.date, league: s.league, n: s.n, excluded: s.excluded };
  const brief = draftBrief({
    us: state.us, them: state.them, n: s.n, bestOf: s.bestOf, date: s.date, used: s.used,
    forecast: remaining(s,true),
    likely: lineupForecast(s.m, s.them, context),
    bans: rankBans(s).slice(0,5), locks:s.locked.them, bansDone:s.bansDone,
  });
  const extra = state.pair && s.analysis ? comparisonBrief(s.analysis,state.pair) : [];
  return (s.drill ? 'Rehearsal only: ' : '') + [brief,...extra].join('\n');
}
async function copyBrief() {
  const button = $('copy');
  try { await navigator.clipboard.writeText(briefText()); button.textContent = 'Copied'; }
  catch { button.textContent = 'Copy blocked by browser'; }
  setTimeout(() => { button.textContent = 'Copy brief'; }, 1600);
}

// ---------- dialogs ----------
function showEvidence(s, player, role, champion, side = 'them') {
  const log = s.m.appearances(player,role,champion,Infinity,s.date).reverse();
  const recent = s.m.appearances(player,role,champion,365,s.date).reverse();
  const since = new Date((dayNumber(s.date)-365)*86400000).toISOString();
  const inspected = s.analysis?.inspect(champion);
  const teamRate = side === 'them' ? inspected?.chance : inspected?.ourChance;
  const playerRate = inspected && !s.locked[side][role] ? s.m.distribution(player,role,{
    date:s.date,league:s.league,n:s.n,excluded:s.excluded,
  }).find(d=>d.champion===champion)?.p : null;
  const rates = playerRate == null ? null : h('p.evidence-rates',null,
    h('b',null,shortName(player)+' '+pct(playerRate)),' · '+ROLES[role]+' pick chance',
    h('br'),h('b',null,shortName(state[side])+' '+pct(teamRate)),' · team pick chance across open roles');
  const d = $('evidence');
  const content = h('div',{id:'evidence-window','aria-live':'polite'});
  const period = h('select',{id:'evidence-range',onchange:()=>update()},
    h('option',{value:'year'},'Past year'),h('option',{value:'all'},'All prior games'));
  function update() {
    const rows = period.value === 'year' ? recent : log;
    const wins = rows.filter(g=>g.won).length;
    const summary = rows.length ? `${rows.length} games, ${wins} wins and ${rows.length-wins} losses.` :
      log.length ? `No games in the past year. Choose All prior games for ${log.length} older appearances.` : 'No earlier games on record in this role. The forecast uses role history.';
    const beginning = period.value === 'year' ? day(since) : 'January 2025';
    const end = s.replay ? 'Draft cutoff: ' : 'Latest data: ';
    content.replaceChildren(h('p',null,summary),h('p.note',null,ROLES[role]+' games since '+beginning+'. '+end+day(s.date)+'. '+
      (rows.length>40?'Showing the 40 most recent games.':'')),
      ...(!rows.length ? [] : [h('table',null,h('thead',null,h('tr',null,h('th',null,'Date'),h('th',null,'Against'),h('th',null,'Event'),h('th.num',null,'Game'),h('th.num',null,'Result'))),
        h('tbody',null,rows.slice(0,40).map(g=>h('tr',null,h('td',null,day(g.date)),h('td',null,shortName(g.against)),h('td',null,g.event),h('td.num',null,g.n),h('td.num',null,g.won?'Won':'Lost'))))) ]));
  }
  d.replaceChildren(h('form',{method:'dialog'},h('button.close',{'aria-label':'Close'},'Close')),
    h('h2',{id:'evidence-title'},`${shortName(player)} on ${champion}`),
    rates,
    inspected ? h('button',{id:'test-ban',onclick:()=>{ d.close(); tryBan(s,champion); }},'Test banning '+champion) : null,
    h('label',{for:'evidence-range'},'Match history '),period,content);
  update(); d.showModal(); d.scrollTop=0;
}
function showMethod() {
  if (reportLoading) {
    $('method').replaceChildren(h('form',{method:'dialog'},h('button.close',null,'Close')),
      h('h2',{id:'method-title'},'Opening test'),h('p',{role:'status'},'Loading the 2026 results…'));
    $('method').showModal(); return;
  }
  if (!backtest) {
    $('method').replaceChildren(h('form',{method:'dialog'},h('button.close',null,'Close')),
      h('h2',{id:'method-title'},'Opening test unavailable'),
      h('p',null,'The results file could not load. The draft still works.'),
      h('button',{onclick:async e=>{ e.target.disabled=true; backtest=await loadReport(); $('method').close(); showMethod(); }},'Retry results'));
    $('method').showModal(); return;
  }
  const r = backtest.results;
  const names = Object.keys(r);
  const top = r['Game Five'];
  const rate = x => x === null ? 'n/a' : (100*x).toFixed(1)+'%';
  const series = backtest.vsRole[0].series;
  $('method').replaceChildren(h('form', { method: 'dialog' }, h('button.close', { 'aria-label': 'Close' }, 'Close')),
    h('h2', { id: 'method-title' }, 'Before the first ban'),
    h('p', null, 'The actual pick made the top five ' + rate(top.all.top5) + ' of the time. The first choice was right ' + rate(top.all.top1) + ' of the time.'),
    h('p', null, 'The test covers ' + top.all.n.toLocaleString('en-US') + ' picks across ' + series.toLocaleString('en-US') + ' multi-game series through ' + day(backtest.window[1]) + '. Each forecast knows the lineup, patch and earlier games. No bans or picks from that game are visible. Weights were fitted in 2025.'),
    h('table', null, h('thead', null, h('tr', null, h('th', null, 'Top five'), h('th.num', null, 'All'), [1, 2, 3, 4, 5].map((n) => h('th.num', null, 'G'+n)))),
      h('tbody', null, names.map((n) => h('tr', null, h('th', {scope:'row'}, n), h('td.num', null, h('b', null, rate(r[n].all.top5))), r[n].byGame.map((g) => h('td.num', null, rate(g.top5))))),
        h('tr', null, h('th', {scope:'row'}, 'Picks'), [top.all, ...top.byGame].map(g => h('td.num', null, g.n.toLocaleString('en-US')))))),
    h('p', null, 'Role meta ranks champions by recent picks for that role. It also removes used champions. The model labeled “Forgets the series” keeps them in the running. Only ' + backtest.vsRole[5].series + ' series reached game 5.'),
    h('p', null, 'Why the older score is higher: the original model reached ' + rate(backtest.allBans.all.top5) + ' when given all bans, including four made after picks started. That test used a wider sample and cannot score the opening board.'),
    h('p', null, 'What a ban is worth: across 5,185 games, picks the player had used recently went with more wins after controlling for team rating and side (coefficient 0.277, standard error 0.088). Replays use the value from 2025 games alone, 0.348. It covers comfort and nothing else, which is why the numbers are fractions of a point.'),
    h('button.link.study-link',{onclick:showBanStudy},'Who picked the targets?'),
    h('p.note',null,$('freshness').textContent),
    h('p', null, 'What it cannot see: scrims, solo queue, substitutions, a new patch in its first days, or a pick a team has been hiding.'));
  for (const row of $('method').querySelectorAll('tbody tr')) {
    [...row.querySelectorAll('td')].forEach((td,i) => td.dataset.label = i ? 'G'+i : 'All');
  }
  $('method').showModal();
}

// ---------- setup and render ----------
function setup() {
  const select = (label, value, options, onchange) => h('label', null, h('span', null, label), h('select', { id:'setting-'+label.replaceAll(' ','-'), onchange: (e) => { const id=e.target.id; onchange(e.target.value); $(id)?.focus({preventScroll:true}); } }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t))));
  const teamOptions = catalog[state.mode].map((t) => [t, t.replace(/\s*\(.*\)$/, '')]);
  const box = $('setup');
  if (state.mode === 'replay') {
    if (state.drill) {
      box.replaceChildren(h('span.note',null,'Rehearsing game '+(state.game+1)+'. Return to replay to change matches.'));
      return;
    }
    const list = seriesOf(state.us);
    box.replaceChildren(select('Our team', state.us, teamOptions, (v) => { state.us = v; const s = seriesOf(v)[0]; pickSeries(s); render(); }),
      select('Series', state.seriesId, list.map((s) => [s.id, `${day(s.date)}  vs ${shortName(s.them)}, ${s.event}`]), (v) => { pickSeries(list.find((s) => s.id === v)); render(); }));
  } else {
    box.replaceChildren(select('Our team', state.us, teamOptions, (v) => { if (state.them === v) state.them=state.us; state.us = v; resetPlan(); render(); }),
      select('Opponent', state.them, teamOptions.filter(([t])=>t!==state.us), (v) => { state.them = v; resetPlan(); render(); }),
      select('Best of', String(state.bestOf), [['3', '3'], ['5', '5']], (v) => { state.bestOf = Number(v); render(); }),
      h('div.buttons', null,
        h('button.plain', {id:'reset-plan',onclick:confirmReset}, 'Start over'),
        h('button.plain', {id:'save-plan-file',onclick:savePlanFile}, 'Save file'),
        h('button.plain', {id:'open-plan-file',onclick:()=> $('plan-file-input').click()}, 'Open file')),
      h('input', {id:'plan-file-input',type:'file',accept:'application/json,.json',hidden:true,onchange:readPlanFile}),
      h('p.note', {id:'plan-file-error','aria-live':'polite'}, planFileError));
    if (state.plan.length>1 || nextSlot(state.plan[0])?.index !== 0) {
      for (const control of box.querySelectorAll('select')) control.disabled=true;
      box.append(h('span.note',null,'Start over to change teams or format.'));
    }
  }
}
function pickSeries(s) { if (!s) return; state.compare = null; state.seriesId = s.id; state.them = s.them; state.game = Math.min(state.game, catalog.records.get(s.id).length - 1); state.step = 0; }
function resetPlan() { planFileError=''; state.compare = null; state.pair = null; state.plan = [emptyGame(true)]; state.game = 0; }

function savePlanFile() {
  const {name,text} = planFile(state);
  const url = URL.createObjectURL(new Blob([text],{type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  try { link.click(); } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function setPlanFileError(error) {
  planFileError=error;
  $('plan-file-error').textContent=error;
  $('status').textContent=error || statusLine(situation());
}

function applyPlanFile(loaded) {
  Object.assign(state,{drill:null},loaded);
  setPlanFileError('');
  restorePending=true;
  render({keepFocus:nextSlot(state.plan[state.game]) ? 'entry' : 'board-heading'});
}

function confirmPlanFile(loaded) {
  const d=$('clear-plan');
  d.replaceChildren(h('h2',{id:'clear-title'},'Replace this plan?'),
    h('p',null,'This replaces all '+state.plan.length+' '+(state.plan.length===1?'game':'games')+' in this tab for '+shortName(state.us)+' vs '+shortName(state.them)+'.'),
    h('div.buttons',null,h('button',{id:'keep-plan',onclick:()=>d.close()},'Keep plan'),
      h('button',{id:'clear-confirm',onclick:()=>{d.close();applyPlanFile(loaded);}},'Open file')));
  d.showModal(); $('keep-plan').focus();
}

async function readPlanFile(event) {
  const input=event.target;
  const file=input.files?.[0];
  input.value='';
  if (!file) return;
  try {
    const result=openPlanFile(await file.text(),catalog.plan,champions);
    if (result.error) return setPlanFileError(result.error);
    setPlanFileError('');
    if (!started(state) && !state.pair) return applyPlanFile(result.state);
    confirmPlanFile(result.state);
  } catch {
    setPlanFileError('The plan file could not be read; choose another file.');
  }
}

function confirmReset() {
  const reset=()=>{resetPlan(); render({keepFocus:'entry'});};
  if (!started(state) && !state.pair) return reset();
  const d=$('clear-plan');
  d.replaceChildren(h('h2',{id:'clear-title'},'Clear this plan?'),
    h('p',null,'This clears all '+state.plan.length+' '+(state.plan.length===1?'game':'games')+' in this tab for '+shortName(state.us)+' vs '+shortName(state.them)+'.'),
    h('div.buttons',null,h('button',{id:'keep-plan',onclick:()=>d.close()},'Keep plan'),
      h('button',{id:'clear-confirm',onclick:()=>{d.close();reset();}},'Clear plan')));
  d.showModal(); $('keep-plan').focus();
}
function planNote() {
  return !tabSaved ? 'Storage unavailable. Refreshing will clear this plan.' :
    started(state) || state.pair ? 'Saved in this tab. The link omits your draft.' : 'Draft actions stay in this tab.';
}
function rememberPlan() {
  tabSaved=saveTab(state);
  if ($('tab-status')) $('tab-status').textContent=planNote();
}

function jumpBar() {
  return h('nav.jump', { 'aria-label':'Draft sections' },
    [['decision','Overview'],['log','Series'],['pools','Pools'],['bans','Bans']].map(([id,label]) =>
      h('button',{ onclick:()=>{ const el=$(id); el.focus({preventScroll:true}); el.scrollIntoView({block:'start'}); } },label)));
}
function switchTab(e) {
  if (e.target.getAttribute('role') !== 'tab') return;
  const tabs = [...e.target.parentElement.querySelectorAll('[role=tab]')];
  const i=tabs.indexOf(e.target);
  const next = {ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
  if (next === undefined) return;
  e.preventDefault(); tabs[next].focus(); tabs[next].click();
}
function printSheet() {
  if (!games.length || !$('decision')) return;
  const s = situation();
  const list = briefText().split('\n');
  $('sheet').replaceChildren(h('h1',null,'Game Five · '+list.shift()),
    h('p',null,s.replay && !s.drill ? s.record.event+' · '+stepLabel(state.step) : statusLine(s)),
    h('p',null,'Current bans: '+(s.bans.join(', ')||'none')),
    h('p',null,'Our picks: '+(s.current.us.picks.filter(Boolean).join(', ')||'none')),
    h('pre',null,list.join('\n')),
    h('p',null,'Pool shares refer to the start of this game. Predictions use earlier pro matches. Source: Leaguepedia, CC BY-SA 3.0.'));
}
function render({ keepFocus } = {}) {
  for (const b of document.querySelectorAll('.bar .tabs button')) b.setAttribute('aria-selected', b.dataset.mode === state.mode ? 'true' : 'false');
  setup();
  const s = situation();
  // Keep comparisons through pool-tab changes, never across a new board position.
  const position = JSON.stringify([state.mode,state.us,state.them,state.seriesId,state.game,state.step,s.current]);
  if (state.position !== position && !restorePending) state.pair=null;
  state.position=position;
  s.boardRows = rankBans(s);
  if (restorePending) {
    if (state.pair && !state.pair.every(c=>s.analysis?.inspect(c))) state.pair=null;
    restorePending=false;
  }
  if (!s.replay) rememberPlan();
  $('app').replaceChildren(decision(s), jumpBar(), seriesLog(s), pools(s), bans(s));
  for (const el of $('app').querySelectorAll('section')) { el.id = el.className; el.tabIndex = -1; }
  for (const tab of document.querySelectorAll('[role=tab]')) tab.tabIndex = tab.getAttribute('aria-selected')==='true' ? 0 : -1;
  if (keepFocus) ($(keepFocus)?.disabled ? $('step-back') : $(keepFocus))?.focus();
  $('status').textContent = planFileError || statusLine(s);
  const q = state.mode === 'replay' ? { us: state.us, series: state.seriesId, game: s.n, step: state.step } : { plan: 1, us: state.us, them: state.them, bo: state.bestOf };
  // Some browsers disallow history changes for a local file. The board still works there.
  try { history.replaceState(null, '', '#'+new URLSearchParams(q)); }
  catch (e) { if (location.protocol !== 'file:') throw e; }
}

async function fetchData(name) {
  if (globalThis.GAME_FIVE_EMBEDDED) return globalThis.GAME_FIVE_EMBEDDED[name];
  const response = await fetch('data/'+name+'.json?schema=2',{ cache:'no-cache', signal:AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('Missing data');
  return response.json();
}
async function loadReport() {
  try {
    const report = await fetchData('backtest');
    if (report.results?.['Game Five']?.byGame?.length===5 && report.vsRole?.length===6 && report.allBans?.all) return report;
  } catch { /* The model and replay do not depend on aggregate test results. */ }
  return null;
}
async function start() {
  reportLoading=true;
  loadReport().then(report=>{
    backtest=report; reportLoading=false;
    if ($('method').open) { $('method').close(); showMethod(); }
  });
  const data=await fetchData('games');
  games = unpack(data);
  if (!games.length) throw new Error('empty');
  $('freshness').textContent = games.length.toLocaleString('en-US')+' drafts · Last match '+day(games.at(-1).date)+(data.fetched ? ' · Source checked '+day(data.fetched) : '');
  showBanStudy = banStudy(h, $('ban-test'), () => fetchData('ban-check'), games.at(-1).date.slice(0,10));
  catalog = seriesIndex(games, REPLAY_FROM);
  const q = new URLSearchParams(location.hash.slice(1));
  state.mode = q.get('plan') ? 'plan' : 'replay';
  const teams = catalog[state.mode];
  if (catalog.plan.length < 2 || teams.length < 2) throw new Error('No matchups');
  if (!teams.includes(state.us)) state.us=teams[0];
  if (teams.includes(q.get('us'))) state.us = q.get('us');
  if (state.mode === 'plan' && teams.includes(q.get('them'))) state.them = q.get('them');
  const list = seriesOf(state.us);
  const chosen = list.find((s) => s.id === q.get('series')) ?? list.find((s) => s.them === DEFAULT_SERIES.them && s.date.startsWith(DEFAULT_SERIES.date)) ?? list[0];
  const keep = state.them;
  state.game = bounded(q.get('game'), 5, 1, 5) - 1;
  pickSeries(chosen);
  if (state.mode === 'plan') {
    state.them = keep !== state.us && teams.includes(keep) ? keep : teams.find(t=>t!==state.us);
    state.bestOf = q.get('bo') === '3' ? 3 : 5; resetPlan();
  } else state.step = bounded(q.get('step'),0,0,SEQUENCE.length);
  champions = new Set(games.flatMap(g=>[...g.first.comp,...g.second.comp]));
  const recovery = loadTab(catalog.plan,champions);
  if (recovery) {
    if (state.mode==='plan' && recovery.us===state.us && recovery.them===state.them && recovery.bestOf===state.bestOf) {
      Object.assign(state,recovery); restorePending=true;
    } else if (state.mode==='replay') savedModes.set('plan',recovery);
  }
  for (const b of document.querySelectorAll('.bar .tabs button')) b.addEventListener('click', () => {
    if (b.dataset.mode === state.mode) return;
    planFileError='';
    savedModes.set(state.mode, { ...state });
    const saved = savedModes.get(b.dataset.mode);
    if (saved) {
      Object.assign(state,{drill:null},saved);
      restorePending=state.mode==='plan' && !saved.position;
    }
    else {
      state.mode = b.dataset.mode; state.drill=null; state.step=0; state.view='them';
      if (state.mode==='plan') {
        if (!catalog.plan.includes(state.us)) state.us = catalog.plan.includes(DEFAULT_SERIES.us) ? DEFAULT_SERIES.us : catalog.plan[0];
        if (state.us === state.them || !catalog.plan.includes(state.them)) state.them=catalog.plan.find(t=>t!==state.us);
        resetPlan();
      }
      else { const list=seriesOf(state.us); pickSeries(list.find(s=>s.them===state.them) ?? list[0]); }
    }
    render();
  });
  $('toggle-setup').addEventListener('click', () => {
    const show = $('toggle-setup').getAttribute('aria-expanded') !== 'true';
    $('toggle-setup').setAttribute('aria-expanded',String(show));
    $('toggle-setup').textContent = show ? 'Close settings' : 'Match settings';
  });
  document.addEventListener('keydown',switchTab);
  $('skip').addEventListener('click',()=>{ $('bans').focus(); $('bans').scrollIntoView({block:'start'}); });
  window.addEventListener('beforeprint', printSheet);
  $('copy').addEventListener('click', copyBrief);
  $('print').addEventListener('click', () => window.print());
  $('open-method').addEventListener('click', showMethod);
  render();
}
start().catch(() => {
  $('app').replaceChildren(h('section.loading',{role:'alert'}, h('h2',null,'Draft history unavailable'),
    h('p',null,'Check your connection and try loading the match again.'),
    h('button',{onclick:()=>location.reload()},'Retry draft')));
  for (const button of document.querySelectorAll('.bar button, #skip')) button.disabled=true;
});
