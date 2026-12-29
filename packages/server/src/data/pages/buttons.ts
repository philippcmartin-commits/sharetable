import { AppError } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { missing } from '../structure/request.ts';
import type { PageRequest } from './building.ts';
import { buttonsOf, partsOf } from './parts.ts';
import { readConfig, storedPage } from './stored.ts';

/** Without a published page there are no clicks to ask about either. */
export function needPublished({ store }: Pick<PageRequest, 'store'>, { interfaceId, pageId }: { interfaceId: Id<'interface'>; pageId: Id<'page'> }): void {
  if (!readConfig(storedPage(store.db, interfaceId, pageId).published)) throw missing();
}
/** What this button of the published page starts, and for records of which table. A draft has no buttons that work. */
export function buttonOn({ store }: Pick<PageRequest, 'store'>, { interfaceId, pageId, buttonId }: { interfaceId: Id<'interface'>; pageId: Id<'page'>; buttonId: string }): { tableId: Id<'table'>; automationId: Id<'automation'> } {
  const page = readConfig(storedPage(store.db, interfaceId, pageId).published);
  if (!page) throw missing();
  const button = buttonsOf(page).find(({ id }) => id === buttonId);
  const tableId = partsOf(page)[0]?.tableId;
  if (!button || !tableId) throw new AppError('notFound', 'This button does not exist');
  if (!button.automationId) throw new AppError('conflict', 'This button opens something and starts nothing');
  return { tableId, automationId: button.automationId };
}
