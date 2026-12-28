import { packPlan, restorePlan } from './tab-plan.js';

const NOT_A_PLAN = 'That is not a Game Five plan. Choose a file made with Save file.';
const teamSlug = (team) => team.toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'team';

export function planFile(state) {
  return {
    name: `game-five-${teamSlug(state.us)}-vs-${teamSlug(state.them)}-g${state.plan.length}.json`,
    text: packPlan(state),
  };
}

export function openPlanFile(text, teams, champions) {
  let file;
  try { file = JSON.parse(text); } catch { return { error: NOT_A_PLAN }; }
  if (file?.v !== 1) return { error: NOT_A_PLAN };
  const missing = [file.us, file.them].find(t => typeof t === 'string' && !teams.includes(t));
  if (missing !== undefined) {
    return { error: `This copy has no recent games for ${missing.slice(0, 60) || 'one of the teams'}. Check that both laptops run the same version.` };
  }
  const state = restorePlan(text, teams, champions);
  return state ? { state } : { error: 'A ban or pick in that file breaks the draft rules, so it was not opened.' };
}
