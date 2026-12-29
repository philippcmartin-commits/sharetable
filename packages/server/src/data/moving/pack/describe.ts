import { baseLookSchema, PARCEL_VERSION, phrase } from '@toastable/shared';
import type { Id, Parcel } from '@toastable/shared';
import type { Database } from '../../../db/open.ts';
import { storedAutomations } from '../../automations/stored.ts';
import { storedPlaces } from '../../extensions/places.ts';
import { picturesOf, readLook } from '../../looks/rows.ts';
import { prepared } from '../../memory/statements.ts';
import { storedInterfaces, storedPages } from '../../pages/stored.ts';
import type { Leftovers } from '../parcel/left.ts';
import type { StillBase } from './still.ts';

const PERSON = /(?<![A-Za-z0-9])usr[A-Za-z0-9]{14}(?![A-Za-z0-9])/g;
interface Around { readAt: string; comparable: ReadonlySet<string>; records: ReadonlyMap<Id<'table'>, number>; withRecords: boolean; people: ReadonlySet<string>; left: Leftovers }

/** Everything of the base except the records. Secrets, allowed addresses, links of forms, tokens, roles, comments and the history stay behind. */
export function describeBase({ db, schema }: StillBase, { readAt, comparable, records, withRecords, people, left }: Around): Parcel {
  const tables = [...schema.tables.values()].map((table): Parcel['tables'][number] => {
    const row = prepared(db, 'SELECT description, next_number FROM tables WHERE id = ?').get(table.id);
    // Where it comes from is not said: the parcel can go to people who must not learn it.
    if (prepared(db, 'SELECT 1 FROM syncs WHERE table_id = ?').get(table.id)) left.add({ where: table.name, what: 'other', how: 'changed', why: phrase('This table was kept up to date by a sync. Here it is an ordinary table') });
    return {
      id: table.id, name: table.name, description: String(row?.['description'] ?? ''), primaryFieldId: table.primaryFieldId ?? table.fields[0]!.id,
      fields: table.fields.map(({ id, name, description, type, options }) => ({ id, name, description, type, options, ...(schema.defaults.has(id) ? { default: schema.defaults.get(id) } : {}), compare: comparable.has(id) })),
      views: viewsOf(db, table.id, table.name, left), nextNumber: withRecords ? Number(row?.['next_number'] ?? 1) : 1, records: records.get(table.id) ?? 0,
    };
  });
  const automations = storedAutomations(db, schema.id).map(({ id, name, description, section, draft, live, parallelRuns }) => ({ id, name, description, section, draft, published: live?.definition ?? null, parallelRuns }));
  const interfaces = storedInterfaces(db, schema.id).map(({ picture, look, navigation, ...one }) => ({
    // Left out when there is none, so that an older version still reads a parcel without pictures and looks.
    ...one, ...(picture ? { picture } : {}), ...(look ? { look } : {}), ...(navigation ? { navigation } : {}),
    pages: storedPages(db, one.id).map(({ id, name, draft, published }) => ({ id, name, draft: JSON.parse(draft) as unknown, published: published === null ? null : JSON.parse(published) as unknown })),
  }));
  const extensionPlaces = storedPlaces(db, schema.id).map(({ id, name, config }) => ({ id, name, use: JSON.parse(config) as unknown }));
  const row = prepared(db, 'SELECT name, look FROM bases WHERE id = ?').get(schema.id);
  const look = readLook(baseLookSchema, row?.['look']);
  const base = { name: String(row?.['name']), timeZone: schema.timeZone, ...(look ? { look } : {}) };
  const inSettings = JSON.stringify([tables, automations, interfaces, extensionPlaces]).match(PERSON) ?? [];
  const settings = JSON.stringify([base, tables, interfaces]);
  const pictures = picturesOf(db, schema.id).filter(({ id }) => settings.includes(id))
    .map(({ id, storageName, mediaType, size, sha256 }) => ({ id, file: { path: storageName, filename: `picture.${mediaType.slice('image/'.length)}`, size, sha256 } }));
  return {
    format: 'toastable-parcel', version: PARCEL_VERSION, from: { program: 'Toastable', id: schema.id, readAt }, base, ...(pictures.length > 0 ? { pictures } : {}),
    people: peopleOf(db, new Set([...people, ...inSettings])), tables, automations, interfaces, ...(extensionPlaces.length > 0 ? { extensionPlaces } : {}), left: left.entries.map(({ said: _, ...one }) => one),
  };
}

/** Personal views belong to one person, not to the base. */
function viewsOf(db: Database, tableId: Id<'table'>, table: string, left: Leftovers): Parcel['tables'][number]['views'] {
  const rows = prepared(db, 'SELECT id, name, config, locked, owner_id FROM views WHERE table_id = ? AND deleted_at IS NULL ORDER BY position, id').all(tableId);
  const personal = rows.filter((row) => row['owner_id'] !== null).length;
  if (personal > 0) left.add({ where: table, what: 'view', how: 'missing', why: phrase('Personal views stay with the person'), count: personal });
  return rows.filter((row) => row['owner_id'] === null).map((row) => ({ id: row['id'] as Id<'view'>, name: String(row['name']), config: JSON.parse(String(row['config'])) as unknown, locked: row['locked'] === 1 }));
}
/** Someone whose account is gone comes along as a name. Their address is free again and may belong to somebody else. */
const peopleOf = (db: Database, ids: ReadonlySet<string>): Parcel['people'] => [...ids].sort().flatMap((id) => {
  const row = prepared(db, 'SELECT name, email, status FROM users WHERE id = ?').get(id);
  return row ? [{ id: id as Id<'user'>, name: String(row['name']), email: row['status'] === 'removed' ? null : String(row['email']) }] : [];
});
