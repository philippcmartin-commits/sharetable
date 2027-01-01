import { buttonInField, t } from '@toastable/shared';
import type { ApiRecord, FieldDescription, Id } from '@toastable/shared';
import { call } from '../api/call.ts';
import { copyText } from '../parts/copyText.ts';
import { say } from '../parts/Toasts.tsx';
import { doorIn, isBehindPage } from '../api/door.ts';
import { homeOf } from '../state/homes.ts';
import { interfacePlace, pathOf } from '../state/place.ts';
import { Clicks } from './Clicks.ts';
import type { ButtonPlace, ClickServer } from './Clicks.ts';
import { openingOf, openNow } from './opening.ts';
import { askFirst } from './ClickAsked.tsx';
import { pageButtonOf } from './pageButtons.ts';

/** A button of the page itself, and not a field of its table. It has a way of its own on the server. */
function onPage({ baseId, fieldId }: ButtonPlace): { page: { baseId: Id<'base'>; interfaceId: Id<'interface'>; pageId: Id<'page'> }; buttonId: string } | null {
  const [door, buttonId] = [doorIn(baseId), buttonInField(fieldId)];
  return door && buttonId !== null ? { page: { baseId: door.baseId, interfaceId: door.interfaceId, pageId: door.pageId }, buttonId } : null;
}
const server: ClickServer = {
  async click(place) {
    const { fieldId, ...params } = place;
    const own = onPage(place);
    const { runId } = await (own ? call('clickPageButton', { params: { ...own.page, buttonId: own.buttonId, recordId: place.recordId } }) : call('clickButton', { params, body: { fieldId } }));
    return runId;
  },
  read(place, runId) {
    const { baseId, tableId, recordId } = place;
    const own = onPage(place);
    return own ? call('readPageClick', { params: { ...own.page, runId } }) : call('readClick', { params: { baseId, tableId, recordId, runId } });
  },
};
export const clicks = new Clicks(server, (message) => { say(message, { bad: true }); });

/** Why this button can't be used, or null. */
export function whyNot(field: FieldDescription): string | null {
  const home = homeOf(field);
  if (field.type !== 'button' || !home) return t('This button is gone.');
  const { set, removes, copiesLink } = pageButtonOf(field) ?? {};
  if (field.options.automationId === null && !set && !removes && !copiesLink) return t('This button does nothing yet. Choose an automation in the settings of the field.');
  // A page says of each field whether it can be used there.
  if (doorIn(home.base.id)?.isDraft) return t('Buttons work when the page is published.');
  if (isBehindPage(home.base.id)) return field.access === 'editable' ? null : t('This button can\'t be used on this page.');
  return home.table.permissions.includes('record.update') ? null : t('You need the right to change records to use this button.');
}
/** The address of the record on this page. Whoever opens it needs the page themselves. */
async function copyLink(baseId: string, recordId: Id<'record'>): Promise<void> {
  const door = doorIn(baseId);
  if (!door) return;
  const { interfaceId, pageId, item } = door;
  const href = new URL(pathOf(interfacePlace(door.baseId, { interfaceId, pageId, recordId, item: item ?? null })), location.origin).href;
  say(await copyText(href) ? t('The link is copied.') : href);
}
/** Also for the keyboard, where the cell and not the button has the focus. */
export function press(field: FieldDescription, record: Pick<ApiRecord, 'id' | 'fields' | 'buttons' | 'hides'>): void {
  // In its cell nothing is to be seen, and so nothing happens there.
  if (record.hides?.includes(field.id)) return;
  const opening = openingOf(field, record);
  const button = pageButtonOf(field);
  if (opening) { if ('href' in opening) askFirst(button, () => { openNow(opening); }); else say(opening.why); return; }
  const home = homeOf(field);
  const why = whyNot(field);
  if (why !== null || !home) { say(why ?? t('This button is gone.')); return; }
  const recordId = record.id as Id<'record'>;
  askFirst(button, () => (button?.copiesLink ? copyLink(home.base.id, recordId) : clicks.click({ baseId: home.base.id, tableId: home.table.id, recordId, fieldId: field.id })));
}
