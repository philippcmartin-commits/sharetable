import { t, tCount } from '@sharetable/shared';
import type { SyncNews } from '@sharetable/shared';
import { PAUSED_LINES } from '../syncs/pauses.ts';

/** What happened, for somebody who sees the names of the table and its base below it. */
export function newsText({ kind, reason, count, tableName }: Pick<SyncNews, 'kind' | 'reason' | 'count' | 'tableName'>): string {
  if (kind === 'paused') return reason ? t('The sync of "{table}" is paused. {why}', { table: tableName, why: PAUSED_LINES[reason] }) : t('The sync of "{table}" is paused.', { table: tableName });
  return tCount(count, 'A record that you made or changed is no longer in "{table}", because it doesn\'t match the conditions of its sync. It is still in the source.',
    '{count} records that you made or changed are no longer in "{table}", because they don\'t match the conditions of its sync. They are still in the source.', { table: tableName });
}
/** null: all of them. */
export const withNewsRead = (syncs: readonly SyncNews[], id: string | null): SyncNews[] => syncs.map((one) => (id === null || one.id === id ? { ...one, unread: false } : one));
