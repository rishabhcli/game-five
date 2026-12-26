import { SEQUENCE, emptyGame, sideOf, picksOf, nextSlot } from './board.js';

// Store only the teams and actions. Never persist forecasts, full source rows or free-form typing.
export const KEY = 'game-five:active-plan:v1';
export const started = s => s.plan.length > 1 || nextSlot(s.plan[0])?.index !== 0 || !s.plan[0].usFirst;
export function packPlan({us,them,bestOf,game,view,plan,compare,pair}) {
  return JSON.stringify({v:1,us,them,bestOf,game,view,compare,pair,rounds:plan.map(g=>({
    first:g.usFirst, winner:g.winner,
    actions:SEQUENCE.slice(0,nextSlot(g)?.index ?? SEQUENCE.length).map(a=>g[sideOf(g,a.team)][a.kind][a.slot]),
  }))});
}

// Reconstruct an ordinary board one legal action at a time. The saved tab is never a source of truth.
export function restorePlan(text, teams, champions) {
  if (typeof text !== 'string' || text.length > 16000) return null;
  let o;
  try { o=JSON.parse(text); } catch { return null; }
  if (o?.v !== 1 || !teams.includes(o.us) || !teams.includes(o.them) || o.us === o.them || ![3,5].includes(o.bestOf)) return null;
  if (!Array.isArray(o.rounds) || !o.rounds.length || o.rounds.length > o.bestOf || !Number.isInteger(o.game) || o.game < 0 || o.game >= o.rounds.length) return null;
  const plan=[], used=new Set(), wins={us:0,them:0};
  for (const [i,r] of o.rounds.entries()) {
    if (typeof r?.first !== 'boolean' || !Array.isArray(r.actions) || r.actions.length > SEQUENCE.length) return null;
    if (![null,'us','them'].includes(r.winner) || (r.winner && r.actions.length !== SEQUENCE.length)) return null;
    const g=emptyGame(r.first);
    const gone=new Set(used);
    for (const [j,c] of r.actions.entries()) {
      const a=SEQUENCE[j];
      if (c === '' && a.kind === 'bans') { /* Deliberate pass. */ }
      else if (!champions.has(c) || gone.has(c)) return null;
      else gone.add(c);
      g[sideOf(g,a.team)][a.kind][a.slot]=c;
    }
    for (const c of picksOf(g)) used.add(c);
    g.winner=r.winner;
    if (g.winner) wins[g.winner]++;
    const clinched=Math.max(wins.us,wins.them)*2>o.bestOf;
    const last=i === o.rounds.length-1;
    if (!last && (!g.winner || clinched)) return null;
    if (last && g.winner && !clinched) return null;
    plan.push(g);
  }
  const pair=Array.isArray(o.pair) && o.pair.length===2 && o.pair[0]!==o.pair[1] && o.pair.every(c=>champions.has(c)) ? o.pair : null;
  return {mode:'plan',us:o.us,them:o.them,bestOf:o.bestOf,game:o.game,view:o.view==='us'?'us':'them',plan,step:0,
    compare:champions.has(o.compare)?o.compare:null,pair};
}

export function loadTab(teams, champions, access = () => sessionStorage) {
  try { return restorePlan(access().getItem(KEY),teams,champions); } catch { return null; }
}
export function saveTab(state, access = () => sessionStorage) {
  try {
    if (started(state) || state.pair) access().setItem(KEY,packPlan(state));
    else access().removeItem(KEY);
    return true;
  } catch { return false; }
}
