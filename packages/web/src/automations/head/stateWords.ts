import { t } from '@sharetable/shared';
import type { AutomationView } from '@sharetable/shared';

type Known = Pick<AutomationView, 'state' | 'stateReason' | 'liveVersion' | 'hasChanges' | 'liveProblems'>;
/** What runs now and what is only a draft, in one sentence. `tone`: how it looks. */
export function stateWords({ state, stateReason, liveVersion, hasChanges, liveProblems }: Known): { short: string; text: string; tone: 'on' | 'off' | 'bad' } {
  if (state === 'pausedLoop') return { short: t('Paused'), text: `${t('Paused, because it ran too often.')} ${stateReason}`.trim(), tone: 'bad' };
  if (liveVersion === null) return { short: t('Draft'), text: t('Only a draft. Nothing runs until you publish it.'), tone: 'off' };
  if (state === 'on' && liveProblems > 0) return { short: t('On, with a problem'),
    text: t('On, but the version that runs can\'t work any more, because something it uses was deleted or changed, or it may not use a secret any more. Repair it below and publish again.'), tone: 'bad' };
  if (state === 'on') return hasChanges ? { short: t('On|automation'), text: t('On. Your changes below are only a draft: the version you published last goes on running.'), tone: 'on' } : { short: t('On|automation'),
    text: t('On. What you see here is what runs.'), tone: 'on' };
  if (hasChanges) return { short: t('Off|automation'), text: t('Off. Your changes below aren\'t published yet.'), tone: 'off' };
  return { short: t('Off|automation'), text: t('Off. It is published and runs as soon as you switch it on.'), tone: 'off' };
}
