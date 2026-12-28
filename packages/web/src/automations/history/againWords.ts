import type { AutomationView, RunView } from '@sharetable/shared';
import { startsFrom, t } from '@sharetable/shared';
import { hasHalfScript } from './runTree.ts';

/** What somebody has to know before a run is repeated. `why`: it can't be, and what to do. The server decides, but nobody should find out by trying. */
export function againWords(run: Pick<RunView, 'version' | 'steps' | 'definition'>, { liveVersion, live, state }: Pick<AutomationView, 'liveVersion' | 'live' | 'state'>): { why: string | null; says: string[] } {
  if (liveVersion === null) return { why: t('This automation isn\'t published, so there is no version that could run. Publish it first.'), says: [] };
  if (state === 'pausedLoop') return { why: t('This automation is paused, because it ran too often. Look at why, and switch it on again first.'), says: [] };
  if (live && startsFrom(live.trigger) !== startsFrom(run.definition.trigger)) return { why: t('This automation starts in another way now, so it can\'t use what started this run.'), says: [] };
  const hasWorked = run.steps.some(({ status }) => status === 'succeeded');
  return { why: null, says: [
    liveVersion === run.version ? t('Version {version} runs, the same as in this run.', { version: String(liveVersion) })
      : t('Version {version} runs, because that is the published one now. This run was version {before}.', { version: String(liveVersion), before: String(run.version) }),
    hasWorked ? t('It gets what started this run, as it was then, and begins with the first step. What already worked is done once more.')
      : t('It gets what started this run, as it was then, and begins with the first step.'),
    ...(hasHalfScript(run) ? [t('A script was interrupted in this run. Part of it may have happened, so check the records first.')] : []),
    ...(state === 'off' ? [t('The automation is switched off and stays that way. Only this one run starts.')] : []),
  ] };
}
