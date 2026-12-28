import { t } from '@sharetable/shared';
import type { FileChanges } from '../files/paths.ts';

/** Which files are new, changed or gone. */
export function FileChangesList({ changes: { added, changed, gone }, none }: { changes: FileChanges; none: string }) {
  if (added.length + changed.length + gone.length === 0) return <p>{none}</p>;
  return (
    <ul>
      {added.length > 0 && <li>{t('New: {files}', { files: added.join(', ') })}</li>}
      {changed.length > 0 && <li>{t('Changed: {files}', { files: changed.join(', ') })}</li>}
      {gone.length > 0 && <li>{t('Gone: {files}', { files: gone.join(', ') })}</li>}
    </ul>
  );
}
