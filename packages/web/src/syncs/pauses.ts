import { t } from '@sharetable/shared';
import type { SyncReason, SyncView } from '@sharetable/shared';

interface Pause { why: string; todo: string }
/** Why a sync rests and what helps, for the people who manage access in one of the two bases. */
export function pauseOf({ reason, isMine, missing }: Pick<SyncView, 'reason' | 'isMine' | 'missing'>): Pause | null {
  switch (reason) {
    case null: return null;
    case 'byPerson': return { why: t('Somebody paused this sync.'), todo: t('Let it go on when you are ready. It then brings everything that has changed in the meantime.') };
    case 'keeper': return isMine
      ? { why: t('This sync works with your rights, and you no longer have all that it needs.'),
        todo: missing.length === 0 ? t('You have them again, so you can let it go on.') : t('Get the missing rights back, or let somebody who has them take the sync over.') }
      : { why: t('The person whose rights this sync uses no longer has all that it needs.'), todo: t('Somebody who has all of these rights can take the sync over.') };
    case 'sourceGone': return { why: t('The table that this sync takes from is in the trash, or gone.'),
      todo: t('Bring that table or its base back from the trash and let the sync go on. Or end the sync: the copy then stays as an ordinary table.') };
    case 'conditions': return { why: t('The conditions of this sync use a field or an option that is gone or has changed.'), todo: t('Change the sync and choose the conditions anew. Until then no record comes or goes by mistake.') };
    case 'circle': return { why: t('What this sync brings came back to it through other syncs, over and over, and changed something each time.'),
      todo: t('Look for a formula, a lookup or a link that uses what another sync brings, and that a sync takes back to where it came from. Change it, or take that field out of one of the syncs. Then let this one go on.') };
    case 'problem': return { why: t('Something went wrong several times in a row.'), todo: t('Let it go on to try once more. If it pauses again, ask whoever looks after this server.') };
  }
}
/** One sentence, where there is no room for what helps. */
export const PAUSED_LINES: Record<SyncReason, string> = {
  byPerson: t('Somebody paused it.|sync'), keeper: t('A right that it needs is missing.'), sourceGone: t('The table that it takes from is in the trash, or gone.'),
  conditions: t('Its conditions use a field or an option that is gone.'), circle: t('Its changes came back to it through other syncs, without an end.'), problem: t('Something went wrong several times in a row.'),
};
/** Taking it over also lets it go on, so whoever isn't the one it works for has two ways. */
export const helpsToTakeOver = ({ reason, isMine }: Pick<SyncView, 'reason' | 'isMine'>): boolean => reason === 'keeper' && !isMine;
