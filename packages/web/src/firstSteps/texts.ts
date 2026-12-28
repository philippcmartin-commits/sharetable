import { t } from '@sharetable/shared';
import type { Purpose } from '../state/place.ts';
import type { StepName, StepState } from './steps.ts';

export const PURPOSE_TEXTS: Record<Purpose, { title: string; text: string }> = {
  me: { title: t('My own, and only I use ShareTable'), text: t('Nobody else comes in. You can change that at any time.') },
  others: { title: t('Mine, and others use ShareTable too'), text: t('They come in from their own computers and phones, as long as this one is on.') },
  always: { title: t('One that is always on for everybody'), text: t('For example a computer in the office that nobody works at.') },
};
export const STEP_TITLES: Record<StepName | 'end', string> = {
  account: t('Your account'), others: t('Let others in'), awake: t('Stay awake'), backups: t('Backups'), workspace: t('First workspace'), end: t('Overview'),
};
export const STATE_TEXTS: Record<StepState, string> = { open: t('Not done'), begun: t('Begun'), done: t('Done') };
