import { buttonInField, isCellError, safeAddress, t } from '@toastable/shared';
import type { ApiRecord, FieldDescription, Id } from '@toastable/shared';
import { doorIn } from '../api/door.ts';
import { tabOf } from '../fields/addresses.ts';
import { homeOf } from '../state/homes.ts';
import { typeOfPage } from '../state/interfaces.ts';
import { goTo, interfacePlace, pathOf } from '../state/place.ts';
import type { InterfacePlace } from '../state/place.ts';
import { pageButtonOf } from './pageButtons.ts';

type Asked = Pick<ApiRecord, 'id' | 'fields' | 'buttons'>;
/** What a button opens for one record. `place`: another page of the interface. `why`: nothing, and the reason. */
type Opening = { href: string; place: InterfacePlace | null } | { why: string };
/** null: this button starts an automation. An address is looked at once more here, whatever the server sent. */
export function openingOf(field: FieldDescription, record: Asked): Opening | null {
  const pageId = pageButtonOf(field)?.pageId;
  if (field.type !== 'button' || (!field.options.address && !pageId)) return null;
  const door = doorIn(homeOf(field)?.base.id ?? '');
  const own = buttonInField(field.id);
  if (own !== null && (!door || door.isDraft)) return { why: t('Buttons work when the page is published.') };
  if (pageId && door) {
    const place = interfacePlace(door.baseId, { interfaceId: door.interfaceId, pageId, recordId: typeOfPage(pageId) === 'record' ? record.id as Id<'record'> : null });
    return { href: pathOf(place), place };
  }
  const value = own === null ? record.fields[field.id] : record.buttons?.[own];
  if (isCellError(value)) return { why: value.message };
  if (typeof value !== 'string' || value === '') return { why: t('There is nothing to open in this record.') };
  const href = safeAddress(value);
  return href === null ? { why: t('This address can\'t be opened.') } : { href, place: null };
}
/** The page that opens gets no hold of this window and doesn't learn where the person came from. */
export const linkTo = (href: string) => ({ href, target: tabOf(href), rel: 'noopener noreferrer' });
/** For the keyboard, where no link has the focus. */
export function openNow({ href, place }: Extract<Opening, { href: string }>): void { if (place) goTo(place); else Object.assign(document.createElement('a'), linkTo(href)).click(); }
