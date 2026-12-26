import { shortName, ROLES } from './engine/dataset.js';
import { alternative, comparisonPair, sharedFallback, points } from './engine/decision.js';

const pct = x => x > 0 && x < .005 ? '<1%' : `${Math.round(x*100)}%`;
const next = (line,champion) => {
  if (!line) return 'No open role';
  const pick = alternative(line.dist,champion);
  return pick ? `${pick.champion} ${pct(pick.p)}` : 'No fallback';
};

export function comparisonBrief(analysis, pair) {
  const rows = pair?.map(analysis.inspect);
  if (rows?.length !== 2 || !rows.every(Boolean)) return [];
  return ['Compare bans (their pick chance / ours; likely fallback):',...rows.map(b=>
    `${b.champion}: ${pct(b.chance)} / ${pct(b.ourChance)}; ${b.target ? shortName(b.target.player)+': ' : ''}${next(b.target,b.champion)}.`)];
}

export function showComparison(h,dialog,{analysis,primary,contested,theirs,ours,firstPick,pinned,onPin,study}) {
  const options = analysis.options();
  const shortlist = analysis.board.map(b=>b.champion);
  const pair = pinned ? [...pinned] : comparisonPair(primary,contested,shortlist,options);
  const common = [...new Set([shortlist[0],contested,...shortlist])].filter(c=>options.includes(c));
  const others = options.filter(c=>!common.includes(c));
  const content = h('div',{id:'pair-values','aria-live':'polite'});
  const tag = c => [c===shortlist[0] ? 'Top comfort target' : '', c===contested ? 'Most contested' : ''].filter(Boolean).join(' · ') || 'Coach’s choice';
  const names = ['First ban option','Second ban option'];
  const controls = names.map((label,i)=>h('select',{id:`option-${i}`,'aria-label':label,onchange:e=>{
    pair[i] = e.target.value; redraw();
  }},[['Shortlist',common],['Other open champions',others]].map(([name,list])=>
    h('optgroup',{label:name},list.map(c=>h('option',{value:c,selected:pair[i]===c},c))))));
  const save = h('button.accent',{id:'pin-pair',onclick:()=>{dialog.close(); onPin([...pair]);}},'Add to brief');
  const redraw = () => {
    for (const [i,control] of controls.entries()) {
      for (const opt of control.options) opt.disabled = opt.value === pair[1-i];
      control.value = pair[i];
    }
    const values = pair.map(analysis.inspect);
    const row = (label,render,cls='')=>h('div.pair-row'+cls,{role:'row'},h('div',{role:'rowheader'},label),
      values.map(b=>h('div',{role:'cell'},render(b))));
    const player = line => line ? `${shortName(line.player)} · ${ROLES[line.role]}` : 'No open role';
    const team = (name,key,chance,drop) => [row(name, b=>pct(b[chance]),'.team-rate'),
      row('Comfort loss',b=>points(b[drop])),
      row('Likely player',b=>b[key] ? player(b[key])+' · '+pct(b[key].p) : 'No open role'), row('If banned',b=>next(b[key],b.champion))];
    const conflicts = values.flatMap(b=>{
      const pick=sharedFallback(b);
      return pick ? [pick+' leads for both players if '+b.champion+' is banned.'] : [];
    });
    content.replaceChildren(h('div.pair-table',{role:'table','aria-label':'Effect of each ban on both teams'},
      h('div.pair-row.pair-labels',{role:'row'},h('div',{role:'columnheader'},'Ban'),...pair.map(c=>h('div',{role:'columnheader'},h('b.sr',null,c),h('span.note',null,tag(c))))),
      team(theirs,'target','chance','theirDrop'),team(ours,'own','ourChance','ourDrop'),
      row('Net comfort',b=>points(b.cost),'.net')),
      ...(conflicts.length ? [h('p.conflict',null,conflicts.join(' '),firstPick ? ' '+firstPick+' has first pick.' : ' Only one team can take that pick.')] : []));
  };
  redraw();
  dialog.replaceChildren(h('form',{method:'dialog'},h('button.close',{'aria-label':'Close options'},'Close')),
    h('h2',{id:'compare-title'},'Compare bans'),
    h('p',null,'Choose two bans to compare. The draft stays as it is.'),
    h('div.pair-controls',null,controls),content,
    h('p.note',null,'Team percentages cover any open role. Player percentages cover a single role. “If banned” shows the named player’s leading option after removing that champion. Comfort loss estimates the cost in model points. A negative loss means the alternatives are more familiar. Net comfort subtracts our loss from theirs before rounding.'),
    h('div.pair-tools',null,save,pinned ? h('button',{id:'remove-pair',onclick:()=>{dialog.close();onPin(null);}},'Remove from brief') : null,
      h('button.link.study-link',{onclick:study},'Who picked the targets?')));
  dialog.showModal(); dialog.scrollTop=0;
}
