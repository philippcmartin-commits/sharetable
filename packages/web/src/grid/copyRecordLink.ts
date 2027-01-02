import { t } from '@toastable/shared';
import type { Id, TableDescription } from '@toastable/shared';
import { copyText } from '../parts/copyText.ts';
import { say } from '../parts/Toasts.tsx';
import { currentPlace, pathOf } from '../state/place.ts';

/** Puts the address of a record in the open view on the clipboard. null: the table stands on a page, where a record has another address. */
export function linkCopier(table: TableDescription, recordId: Id<'record'>): (() => void) | null {
  const place = currentPlace();
  const viewId = place.page === 'base' ? place.viewId ?? table.views[0]?.id : undefined;
  if (place.page !== 'base' || !viewId) return null;
  const address = location.origin + pathOf({ ...place, tableId: table.id, viewId, recordId });
  return () => { void copyText(address).then((isDone) => { say(isDone ? t('Link copied') : t('Copying didn’t work. Open the record: its menu has the link too.')); }); };
}
