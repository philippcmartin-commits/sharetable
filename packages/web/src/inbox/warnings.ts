import { t } from '@sharetable/shared';
import type { InboxWarning, ServerWarning } from '@sharetable/shared';

const WARNINGS: Record<ServerWarning['kind'], string> = {
  noCopy: t('No good backup for more than 3 days'),
  folderBehind: t('A folder for backups is behind by more than 3 days'),
  lowSpace: t('Less than 5 GB of free space'),
};
export const warningText = ({ kind }: Pick<ServerWarning, 'kind'>): string => WARNINGS[kind];
/** `path` null: the disk with the data, or all folders. */
export const warningPlace = ({ kind, path }: Pick<ServerWarning, 'kind' | 'path'>): string => path ?? (kind === 'lowSpace' ? t('The disk with the data') : t('All folders'));
/** null: all of them. */
export const withWarningRead = (warnings: readonly InboxWarning[], id: string | null): InboxWarning[] =>
  warnings.map((one) => (one.unread && (id === null || one.id === id) ? { ...one, unread: false } : one));
