import { AppError, cutShort, newId } from '@toastable/shared';
import type { BodyOf, Id, InterfaceLook, InterfaceNavigation, InterfacePicture, PageConfig } from '@toastable/shared';
import { inTransaction } from '../../db/open.ts';
import { needOwnPictures, storedLook } from '../looks/rows.ts';
import { prepared } from '../memory/statements.ts';
import { place } from '../structure/order.ts';
import { nextPosition } from '../structure/request.ts';
import type { PageRequest } from './building.ts';
import { storedAddresses } from './addresses.ts';
import { lookThrough, schemaOf } from './building.ts';
import { needOwnReach } from './rights.ts';
import { readConfig, storedInterface, storedPage } from './stored.ts';
import type { StoredPage } from './stored.ts';

type InterfaceId = Id<'interface'>;
type Building = PageRequest;
const now = ({ store }: Building): string => new Date(store.nowMs).toISOString();


/** At the end of the list. `made` is told the ID inside the transaction. `id`: where it is known beforehand, also for `createPage`. */
type NewInterface = Omit<BodyOf<'createInterface'>, 'picture'> & { picture?: InterfacePicture | undefined; look?: InterfaceLook | null | undefined; navigation?: InterfaceNavigation | null | undefined };
export function createInterface(building: Building, input: NewInterface, made: (id: InterfaceId) => void, id = newId('interface')): InterfaceId {
  inTransaction(building.store.db, () => { made(addInterface(building, input, id)); });
  return id;
}
/** Inside a transaction of whoever calls. */
export function addInterface(building: Building, { name, description, picture, look, navigation }: NewInterface, id = newId('interface')): InterfaceId {
  const { store: { db }, baseId } = building;
  prepared(db, 'INSERT INTO interfaces (id, base_id, name, description, position, created_at, icon, color, look, navigation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, baseId, name, description, nextPosition(db, 'interfaces', baseId), now(building), picture?.icon ?? null, picture?.color ?? null, storedLook(look), navigation ?? null);
  return id;
}
export function updateInterface({ store: { db }, baseId, may }: Building, id: InterfaceId, { name, description, picture, look, navigation, before }: BodyOf<'updateInterface'>): void {
  inTransaction(db, () => {
    const stored = storedInterface(db, baseId, id);
    if (before) {
      storedInterface(db, baseId, before);
      if (!may('record.read', { level: 'interface', id: before })) throw new AppError('notFound', 'This interface does not exist');
    }
    const wears = picture === undefined ? stored.picture : picture;
    needOwnPictures(db, baseId, look, ['look']);
    prepared(db, 'UPDATE interfaces SET name = ?, description = ?, icon = ?, color = ?, look = ?, navigation = ? WHERE id = ?').run(
      name ?? stored.name, description ?? stored.description, wears?.icon ?? null, wears?.color ?? null,
      storedLook(look === undefined ? stored.look : look), navigation === undefined ? stored.navigation : navigation, id,
    );
    if (before !== undefined && before !== id) place(db, 'interfaces', baseId, id, before);
  });
}
/** Its pages go with it and come back with it. */
export function removeInterface(building: Building, id: InterfaceId): void {
  const { store: { db }, baseId } = building;
  storedInterface(db, baseId, id);
  inTransaction(db, () => { prepared(db, 'UPDATE interfaces SET deleted_at = ? WHERE id = ?').run(now(building), id); });
}

function insertPage(building: Building, interfaceId: InterfaceId, name: string, draft: string, id = newId('page')): Id<'page'> {
  const { store: { db } } = building;
  prepared(db, 'INSERT INTO pages (id, interface_id, name, position, draft, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, interfaceId, name, nextPosition(db, 'pages', interfaceId), draft, now(building));
  return id;
}
const settledDraft = (building: Building, draft: PageConfig): PageConfig => { const schema = schemaOf(building); return storedAddresses(draft, schema, lookThrough(building.gate, schema).seen); };
export const createPage = (building: Building, interfaceId: InterfaceId, input: BodyOf<'createPage'>, id?: Id<'page'>): Id<'page'> =>
  inTransaction(building.store.db, () => addPage(building, interfaceId, input, id));
/** Inside a transaction of whoever calls. */
export function addPage(building: Building, interfaceId: InterfaceId, { name, draft: sent }: BodyOf<'createPage'>, id?: Id<'page'>): Id<'page'> {
  const draft = settledDraft(building, sent);
  needOwnReach(building, { before: null, draft, interfaceId });
  return insertPage(building, interfaceId, name, JSON.stringify(draft), id);
}
/** What is left out stays as it is. Readers go on seeing what was published, except for the name and the place. */
export function updatePage(building: Building, interfaceId: InterfaceId, id: Id<'page'>, { name, draft: sent, before, ifRevision }: BodyOf<'updatePage'>): void {
  const { store: { db } } = building;
  const draft = sent && settledDraft(building, sent);
  inTransaction(db, () => {
    const stored = storedPage(db, interfaceId, id);
    needSameRevision(stored, ifRevision);
    if (draft) needOwnReach(building, { before: readConfig(stored.draft), draft, interfaceId });
    if (draft || name !== undefined) prepared(db, 'UPDATE pages SET name = ?, draft = ?, revision = revision + 1 WHERE id = ?').run(name ?? stored.name, draft ? JSON.stringify(draft) : stored.draft, id);
    if (before === undefined || before === id) return;
    if (before !== null) storedPage(db, interfaceId, before);
    place(db, 'pages', interfaceId, id, before);
  });
}
export function needSameRevision({ revision }: StoredPage, seen: string | undefined): void {
  if (seen !== undefined && seen !== String(revision)) throw new AppError('conflict', 'Somebody else changed this page in the meantime. Load it again before you change it', { path: ['ifRevision'] });
}

/** Right behind the page it is a copy of. */
export function duplicatePage(building: Building, interfaceId: InterfaceId, id: Id<'page'>): Id<'page'> {
  const { store: { db } } = building;
  return inTransaction(db, () => {
    const stored = storedPage(db, interfaceId, id);
    const draft = needReadable(stored.draft);
    needOwnReach(building, { before: draft, draft, interfaceId });
    const next = prepared(db, 'SELECT id FROM pages WHERE interface_id = ?1 AND (position, id) > (SELECT position, id FROM pages WHERE id = ?2) ORDER BY position, id LIMIT 1').get(interfaceId, id)?.['id'];
    const copy = insertPage(building, interfaceId, `${cutShort(stored.name, 248)} (copy)`, stored.draft);
    if (next) place(db, 'pages', interfaceId, copy, String(next));
    return copy;
  });
}
export function needReadable(text: string): PageConfig {
  const config = readConfig(text);
  if (!config) throw new AppError('invalidValue', 'The settings of this page cannot be read any more');
  return config;
}
export function removePage(building: Building, interfaceId: InterfaceId, id: Id<'page'>): void {
  const { store: { db } } = building;
  storedPage(db, interfaceId, id);
  inTransaction(db, () => { prepared(db, 'UPDATE pages SET deleted_at = ? WHERE id = ?').run(now(building), id); });
}
