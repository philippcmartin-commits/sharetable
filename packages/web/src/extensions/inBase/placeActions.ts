import { t } from '@sharetable/shared';
import type { BaseDescription, ExtensionPlaceSummary, ExtensionUse, Id } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import type { MenuItem } from '../../parts/Menu.tsx';
import { say, tell } from '../../parts/Toasts.tsx';
import { basePlace, currentPlace, goTo } from '../../state/place.ts';
import { loadBase } from '../../state/places.ts';
import { moveItems } from '../../structure/placeMenus.ts';
import { may } from '../../structure/rights.ts';
import { restoreMessages } from '../../trash/restoreMessages.ts';

type BaseId = Id<'base'>;
type PlaceId = Id<'extensionPlace'>;
/** The questions about an extension beside the tables. */
export type AskingPlace = { kind: 'newExtensionPlace' } | { kind: 'extensionPlace' | 'renameExtensionPlace'; place: Pick<ExtensionPlaceSummary, 'id' | 'name'> };

export async function createPlace(baseId: BaseId, name: string, use: ExtensionUse): Promise<void> {
  const { id } = await call('createExtensionPlace', { params: { baseId }, body: { name, use } });
  await loadBase();
  goTo(basePlace(baseId, { part: 'extension', extensionPlaceId: id }));
}
/** `ifRevision`: what the person had before them. */
export async function savePlace(baseId: BaseId, extensionPlaceId: PlaceId, changes: { name?: string; use?: ExtensionUse; ifRevision?: string }): Promise<void> {
  await call('updateExtensionPlace', { params: { baseId, extensionPlaceId }, body: changes });
  await loadBase();
}
/** `before` null: to the end. */
export async function orderPlace(baseId: BaseId, extensionPlaceId: PlaceId, before: PlaceId | null): Promise<void> {
  await call('updateExtensionPlace', { params: { baseId, extensionPlaceId }, body: { before } });
  await loadBase();
}
async function removePlace(baseId: BaseId, { id, name }: Pick<ExtensionPlaceSummary, 'id' | 'name'>): Promise<void> {
  await call('removeExtensionPlace', { params: { baseId, extensionPlaceId: id } });
  const now = currentPlace();
  if (now.page === 'base' && now.extensionPlaceId === id) goTo(basePlace(baseId));
  await loadBase();
  say(t('"{name}" is in the trash.', { name }), { action: { label: t('Undo'), run: () => { tell(call('restore', { params: { baseId }, body: { id } }).then(async (answer) => {
    await loadBase();
    for (const message of restoreMessages(name, answer)) say(message);
  })); } } });
}
export function placeMenu(base: BaseDescription, place: Pick<ExtensionPlaceSummary, 'id' | 'name'>, ask: (asking: AskingPlace) => void): MenuItem[] {
  if (!may(base, 'schema.manage')) return [];
  return [
    { label: t('Settings'), icon: 'gear', onSelect: () => { ask({ kind: 'extensionPlace', place }); } },
    { label: t('Rename'), icon: 'pencil', onSelect: () => { ask({ kind: 'renameExtensionPlace', place }); } },
    ...moveItems(base.extensions ?? [], place.id, (id, before) => orderPlace(base.id, id, before)),
    { label: t('Delete'), icon: 'trash', danger: true, line: true, onSelect: () => { tell(removePlace(base.id, place)); } },
  ];
}
