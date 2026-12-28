import { locale, t } from '@sharetable/shared';
import type { AutomationSummary, Id } from '@sharetable/shared';
import { whenText } from '../../parts/When.tsx';
import { RUN_WORDS } from '../history/runWords.ts';

export interface Section { /** Empty: those without one. */ name: string; automations: AutomationSummary[] }
/** Those without a section first, then the sections by name. The order inside is that of the server. */
export function sectionsOf(all: readonly AutomationSummary[], text = ''): Section[] {
  const wanted = text.trim().toLowerCase();
  const groups = Map.groupBy(all.filter(({ name, section }) => `${name} ${section}`.toLowerCase().includes(wanted)), ({ section }) => section);
  return [...groups].map(([name, automations]) => ({ name, automations })).toSorted((a, b) => Number(a.name !== '') - Number(b.name !== '') || a.name.localeCompare(b.name, locale()));
}
/** Second line in the list: what is wrong, or else the last run. `runId`: the run that is meant. */
export function rowWords(one: AutomationSummary, now: number): { text: string; isBad: boolean; runId?: Id<'run'> } {
  if (one.state === 'pausedLoop') return { text: t('Paused, ran too often'), isBad: true };
  if (one.liveProblems > 0) return { text: t('Something it uses is missing'), isBad: true };
  if (one.lastRun) {
    const { word, tone } = RUN_WORDS[one.lastRun.status];
    return { text: `${word} ${whenText(one.lastRun.at, now)}`, isBad: tone === 'bad', runId: one.lastRun.id };
  }
  if (one.liveVersion === null) return { text: t('Draft'), isBad: false };
  return { text: t('Hasn\'t run yet'), isBad: false };
}
