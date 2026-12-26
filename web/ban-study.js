const count = n => n.toLocaleString('en-US');
const rate = (n,total) => `${count(n)} (${(100*n/total).toFixed(1)}%)`;
const signed = x => `${x>0 ? '+' : ''}${(x*100).toFixed(2)}`;
const interval = range => `${signed(range[0])} to ${signed(range[1])}`;
const scopes = [['all','All games'],['game 1','Game 1'],['game 2','Game 2'],['games 3-5','Games 3 to 5']];

// A stale or malformed optional report should never prevent a replay.
export function validateStudy(data, lastMatch) {
  if (data?.window?.[1] !== lastMatch) return false;
  return scopes.every(([k]) => {
    const t = k === 'all' ? data.paired : data.byDepth?.[k];
    const d = t?.different;
    const ints = [t?.views,t?.agreeOpen,t?.shared?.n,d?.n,d?.series,d?.boardOnly,d?.contestedOnly,d?.both,d?.neither,d?.boardUs,d?.contestedUs];
    const ci = x => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite);
    return ints.every(n => Number.isInteger(n) && n >= 0) && t.shared.n <= t.views && d.n === t.shared.n - t.agreeOpen &&
      d.n === d.boardOnly + d.contestedOnly + d.both + d.neither && d.boardUs + d.boardOnly + d.both <= d.n &&
      d.contestedUs + d.contestedOnly + d.both <= d.n && (d.n === 0 ||
        (ci(d.ci95) && ci(d.netCi95) && Number.isFinite(d.gap) && Number.isFinite(d.netGap)));
  });
}

function studyResults(h,t) {
  const d = t.different;
  if (!d.n) return [h('p',null,'No different targets survived all bans in this group.')];
  const b = d.boardOnly + d.both, c = d.contestedOnly + d.both;
  const tr = (title,x,y) => h('tr',null,h('th',{scope:'row'},title),h('td.num',null,rate(x,d.n)),h('td.num',null,rate(y,d.n)));
  return [
    h('p.sample',null,h('b',null,`${count(d.n)} team views in ${count(d.series)} series`),
      ' where the rules named different champions and neither was banned.'),
    h('table',{'aria-label':'Who took each suggested ban target'},
      h('thead',null,h('tr',null,h('th',{scope:'col'},'Picked by'),h('th.num',{scope:'col'},'Game Five'),h('th.num',{scope:'col'},'Most contested'))),
      h('tbody',null,tr('Opponent',b,c),tr('Our side',d.boardUs,d.contestedUs),tr('Neither',d.n-b-d.boardUs,d.n-c-d.contestedUs))),
    h('p',null,`The opponent took only Game Five’s target ${d.boardOnly} times, only the most contested target ${d.contestedOnly} times, both ${d.both} times and neither ${d.neither} times.`),
    h('p',null,'Opponent pick rate, Game Five minus most contested: ',h('b',null,signed((b-c)/d.n)+' percentage points'),` (95% interval: ${interval(d.ci95)}).`),
    h('details',null,h('summary',null,'What if we count our own picks too?'),
      h('p',null,'Count +1 if the opponent used the target, −1 if our side used it, and 0 otherwise. Game Five scored ',h('b',null,b-d.boardUs),` versus ${c-d.contestedUs}. The difference per 100 views was ${signed((b-d.boardUs-c+d.contestedUs)/d.n)} (95% interval: ${interval(d.netCi95)}). This assumes both teams value the pick equally.`)),
    h('p.note',null,`Of ${count(t.views)} views, both calls stayed open in ${count(t.shared.n)}. The rules agreed in ${count(t.agreeOpen)} of those. Each game has two team views. Intervals resample whole series 2,000 times.`),
    h('p.limit',null,'Coaches chose which champions to leave open. These counts cannot tell us if a ban would change the winner.'),
  ];
}

// Load only when requested. A closed or reopened dialog ignores late requests.
export function banStudy(h, dialog, fetchReport, lastMatch) {
  let cached, request = 0;
  const title = () => [h('form',{method:'dialog'},h('button.close',{'aria-label':'Close ban comparison'},'Close')),
    h('h2',{id:'ban-test-title'},'Who picked the targets?')];
  const open = async () => {
    const ticket = ++request;
    dialog.replaceChildren(...title(),h('p',{role:'status'},'Loading the paired test…'));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    if (!cached) {
      try {
        const data = await fetchReport();
        if (validateStudy(data,lastMatch)) cached = data;
      } catch { /* This optional data can be retried in the dialog. */ }
    }
    if (!dialog.open || request !== ticket) return;
    if (!cached) {
      dialog.replaceChildren(...title(),h('p',{role:'alert'},'The paired test is unavailable. The draft still works.'),h('button',{onclick:open},'Retry comparison'));
      dialog.querySelector('button:last-of-type:not(.close)').focus();
      return;
    }
    const body = h('div',{'aria-live':'polite',id:'study-result'},studyResults(h,cached.paired));
    const select = h('select',{id:'study-depth',onchange:e=>{
      const key = e.target.value;
      body.replaceChildren(...studyResults(h,key === 'all' ? cached.paired : cached.byDepth[key]));
    }},scopes.map(([value,label])=>h('option',{value},label)));
    dialog.replaceChildren(...title(), h('p',null,'Before bans, Game Five targets player comfort. The other rule takes the legal champion picked or banned most often worldwide, weighting recent drafts more heavily.'),
      h('label',{for:'study-depth'},'2026 openings ',select),body);
    dialog.querySelector('.close').focus({preventScroll:true});
  };
  return open;
}
