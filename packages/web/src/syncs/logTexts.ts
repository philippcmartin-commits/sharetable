import { t } from '@sharetable/shared';
import type { SyncLogEntry, SyncReason } from '@sharetable/shared';
import { PAUSED_LINES } from './pauses.ts';

/** What happened, as a sentence. The record stands beside it as a link, and its name isn't said here. */
export function logText({ kind, by, reason, field }: Pick<SyncLogEntry, 'kind' | 'by' | 'reason' | 'field'>): string {
  switch (kind) {
    case 'made': return by ? t('{name} made this sync.', { name: by.name }) : t('This sync was made.');
    case 'changed': return by ? t('{name} changed this sync.', { name: by.name }) : t('This sync was changed.');
    case 'paused': return pausedText(by?.name, reason);
    case 'resumed': return by ? t('{name} let it go on.|sync', { name: by.name }) : t('It goes on.|sync');
    case 'takenOver': return by ? t('{name} took it over. It works with their rights now.|sync', { name: by.name }) : t('Somebody took it over. It works with their rights now.|sync');
    case 'compared': return t('All records were compared.');
    case 'conflict': return field
      ? t('"{field}" was changed on both sides at the same time. The source won. The other value is in the history of the record.', { field: field.name })
      : t('A field was changed on both sides at the same time. The source won. The other value is in the history of the record.');
    case 'skipped': return field ? t('A change of "{field}" could not be saved on the other side.', { field: field.name }) : t('A change of a record could not be saved on the other side.');
    case 'left': return t('A record that was made or changed in the copy doesn\'t match the conditions. It is only in the source now.');
    case 'followed': return field ? t('"{field}" got the type or the options that it has in the source.', { field: field.name }) : t('A field got the type or the options that it has in the source.');
    case 'namesShared': return field ? t('A name for "{field}" belongs to several records here, so it was not linked.', { field: field.name }) : t('A name belongs to several records here, so it was not linked.');
    case 'namesTaken': return field ? t('A name for "{field}" was not linked. Its record takes only one link, and another record has it.', { field: field.name })
      : t('A name was not linked. Its record takes only one link, and another record has it.');
    case 'namesEnded': return field ? t('"{field}" follows the names of the source no longer. Its links stay.', { field: field.name }) : t('A link follows the names of the source no longer. Its links stay.');
    case 'released': return field
      ? t('"{field}" is an ordinary field of the copy now. What it was taken from is gone, or no longer synced.', { field: field.name })
      : t('A field is an ordinary one of the copy now. What it was taken from is gone, or no longer synced.');
  }
}
function pausedText(name: string | undefined, reason: SyncReason | null): string {
  if (name) return t('{name} paused it.|sync', { name });
  return reason === null || reason === 'byPerson' ? t('It was paused.|sync') : t('It paused by itself. {why}|sync', { why: PAUSED_LINES[reason] });
}
/** Only these are about one record. */
export const isAboutRecord = ({ kind }: Pick<SyncLogEntry, 'kind'>): boolean => kind === 'conflict' || kind === 'skipped' || kind === 'left' || kind === 'namesShared' || kind === 'namesTaken';
/** The last time that all records were compared, as far back as these entries reach. */
export const lastCompared = (entries: readonly Pick<SyncLogEntry, 'kind' | 'at'>[]): string | null => entries.find(({ kind }) => kind === 'compared')?.at ?? null;
