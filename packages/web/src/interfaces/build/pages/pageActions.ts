import { t } from '@sharetable/shared';
import type { Id, InterfaceSummary, PageSummary } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { say, tell } from '../../../parts/Toasts.tsx';
import { askBeforeOpening } from '../../../state/openQuestion.ts';
import { loadInterfaces } from '../../../state/interfaces.ts';
import { basePlace, currentPlace, goTo, interfacePlace } from '../../../state/place.ts';
import { copyName } from '../../../structure/freeName.ts';

type BaseId = Id<'base'>;
type PageId = Id<'page'>;
const bringBack = (baseId: BaseId, id: PageId | Id<'interface'>, name: string, then: () => void) => ({ action: { label: t('Undo'), run: () => {
  tell(askBeforeOpening((open) => call('restore', { params: { baseId }, body: { id, open: open as Id<'table'>[] } })).then(async () => { say(t('"{name}" is back.', { name })); await loadInterfaces(); then(); }));
} } });
/** `before`: null for the end. */
export async function movePage(baseId: BaseId, interfaceId: Id<'interface'>, pageId: PageId, before: PageId | null): Promise<void> {
  await call('updatePage', { params: { baseId, interfaceId, pageId }, body: { before } });
  await loadInterfaces();
}
export async function copyPage(baseId: BaseId, inside: InterfaceSummary, page: PageSummary): Promise<void> {
  const params = { baseId, interfaceId: inside.id, pageId: page.id };
  const made = await call('duplicatePage', { params });
  await call('updatePage', { params: { ...params, pageId: made.id }, body: { name: copyName(page.name, inside.pages.map(({ name }) => name)) } });
  await loadInterfaces();
  goTo(interfacePlace(baseId, { interfaceId: inside.id, pageId: made.id, isBuilding: true }));
}
export async function takeBack(baseId: BaseId, interfaceId: Id<'interface'>, { id, name }: PageSummary): Promise<void> {
  await call('unpublishPage', { params: { baseId, interfaceId, pageId: id } });
  await loadInterfaces();
  say(t('Readers can\'t open "{name}" any more. You can go on building it.', { name }));
}
export async function removePage(baseId: BaseId, inside: InterfaceSummary, { id, name }: PageSummary): Promise<void> {
  await call('removePage', { params: { baseId, interfaceId: inside.id, pageId: id } });
  const place = currentPlace();
  const isOpen = place.page === 'interface' && place.pageId === id;
  if (isOpen) goTo(interfacePlace(baseId, { interfaceId: inside.id, pageId: inside.pages.find((page) => page.id !== id)?.id ?? null, isBuilding: place.isBuilding }));
  await loadInterfaces();
  say(t('"{name}" is in the trash of the base.', { name }), bringBack(baseId, id, name, () => { if (isOpen) goTo(place); }));
}
export async function removeInterface(baseId: BaseId, { id, name }: InterfaceSummary): Promise<void> {
  await call('removeInterface', { params: { baseId, interfaceId: id } });
  goTo(basePlace(baseId));
  await loadInterfaces();
  say(t('"{name}" and its pages are in the trash of the base.', { name }), bringBack(baseId, id, name, () => { goTo(interfacePlace(baseId, { interfaceId: id })); }));
}
