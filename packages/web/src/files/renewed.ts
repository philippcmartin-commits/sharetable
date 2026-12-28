import { t } from '@sharetable/shared';
import type { ReadAttachment, ReadCell } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { isByLink } from '../api/linkDoor.ts';
import { itemsOf } from '../fields/look.ts';

export const filesIn = (value: ReadCell | undefined): ReadAttachment[] => itemsOf(value).filter((item): item is ReadAttachment => typeof item === 'object' && 'filename' in item);

/** Asks for the same file once more. Fails if it isn't there any more, or if whoever asks may not see it any more. */
export type Renew = (fileId: string) => Promise<ReadAttachment>;
interface CellPlace { baseId: string; tableId: string; recordId: string; fieldId: string }
/**
 * For whoever has only a link, the address of a file is over after some minutes, and a page can stand open for hours. undefined: addresses here don't end.
 * If the link is over, this request is also how the page learns of it.
 */
export function renewFor({ fieldId, ...record }: CellPlace): Renew | undefined {
  if (!isByLink(record.baseId)) return undefined;
  return async (fileId) => {
    const { fields } = await call('readRecord', { params: record });
    const found = filesIn((Object.hasOwn(fields, fieldId) ? fields[fieldId] : null) as ReadCell).find(({ id }) => id === fileId);
    if (!found) throw new Error(t('This file can\'t be opened any more.'));
    return found;
  };
}
