import { t } from '@toastable/shared';
import type { ApiRecord, FieldDescription, Id } from '@toastable/shared';
import { call } from '../api/call.ts';
import { say } from '../parts/Toasts.tsx';
import { doorIn, isBehindPage } from '../api/door.ts';
import { homeOf } from '../state/homes.ts';
import { Clicks } from './Clicks.ts';
import type { ButtonPlace, ClickServer } from './Clicks.ts';
import { openingOf, openNow } from './opening.ts';
import { pageButtonIn } from './pageButtons.ts';

/** A button of the page itself, and not a field of its table. It has a way of its own on the server. */
function onPage({ baseId, fieldId }: ButtonPlace): { page: { baseId: Id<'base'>; interfaceId: Id<'interface'>; pageId: Id<'page'> }; buttonId: string } | null {
  const [door, buttonId] = [doorIn(baseId), pageButtonIn(fieldId)];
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
  if (field.options.automationId === null) return t('This button does nothing yet. Choose an automation in the settings of the field.');
  // A page says of each field whether it can be used there.
  if (doorIn(home.base.id)?.isDraft) return t('Buttons work when the page is published.');
  if (isBehindPage(home.base.id)) return field.access === 'editable' ? null : t('This button can\'t be used on this page.');
  return home.table.permissions.includes('record.update') ? null : t('You need the right to change records to use this button.');
}
/** Also for the keyboard, where the cell and not the button has the focus. */
export function press(field: FieldDescription, record: Pick<ApiRecord, 'id' | 'fields' | 'buttons'>): void {
  const opening = openingOf(field, record);
  if (opening) { if ('href' in opening) openNow(opening); else say(opening.why); return; }
  const home = homeOf(field);
  const why = whyNot(field);
  if (why !== null || !home) { say(why ?? t('This button is gone.')); return; }
  void clicks.click({ baseId: home.base.id, tableId: home.table.id, recordId: record.id as Id<'record'>, fieldId: field.id });
}
