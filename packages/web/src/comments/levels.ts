import { t } from '@sharetable/shared';
import type { RecordNotifications } from '@sharetable/shared';

/** What somebody chose for one record. `base`: nothing of its own. */
export type RecordChoice = 'base' | 'mentions' | 'comments' | 'nothing';
export function choiceOf({ following, level }: Pick<RecordNotifications, 'following' | 'level'>): RecordChoice {
  if (level === 'off') return 'nothing';
  if (level === 'mentions') return 'mentions';
  return level === 'following' && following ? 'comments' : 'base';
}
/** Following and its level always go together, so nobody follows a record and then hears nothing. */
export const BODY_OF: Record<RecordChoice, { following: boolean; level: RecordNotifications['level'] }> = {
  base: { following: false, level: null }, mentions: { following: false, level: 'mentions' }, comments: { following: true, level: 'following' }, nothing: { following: false, level: 'off' },
};
/** What counts in the end. */
export function levelText({ following, effective }: Pick<RecordNotifications, 'following' | 'effective'>): string {
  if (effective === 'off') return t('Muted');
  return effective === 'all' || (effective === 'following' && following) ? t('Every comment') : t('Mentions only');
}
