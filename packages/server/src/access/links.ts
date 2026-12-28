import type { Door, Field, FieldType, Id } from '@sharetable/shared';
import type { LinkSight } from '../data/gate.ts';
import type { AccessField } from '../data/access/rows.ts';
import { openPage } from './page.ts';
import type { OpenPage } from './page.ts';
import type { Reader } from './reader.ts';
import { fieldAccessIn, openInBoth } from './sight.ts';
import { rulesOnPage, tableAccess } from './table.ts';
import type { Who } from './who.ts';

type Options<T extends FieldType> = Extract<Field, { type: T }>['options'];

/** What someone sees of a table's records where they appear as links or lookups. null: nothing. */
export function linkSight(reader: Reader, who: Who, door: Door, tableId: Id<'table'>): LinkSight | null {
  const primary = reader.store.primaryField(tableId);
  const named = primary !== null && reader.liveFields(tableId).some((field) => field.id === primary);
  if (door.via === 'base') {
    const table = tableAccess(reader, who, door, tableId);
    if (!table.permissions.has('record.read')) return null;
    return { recordFilters: table.recordFilters, nameReadable: named && (table.fields.get(primary) ?? 'hidden') !== 'hidden' };
  }
  // By adding a link field the builder decided that names are shown, so no role on the linked table is needed.
  // Rules that apply to the person still count, those for everyone too: they protect the table for good.
  const page = openPage(reader, who, door);
  const place = reader.livePlace({ level: 'table', id: tableId });
  if (!page || place?.baseId !== page.baseId || who.limit('record.read', place) || !linkedTables(reader, page).has(tableId)) return null;
  const sight = rulesOnPage(reader, who, page.rights, tableId);
  const seen: LinkSight = { recordFilters: sight.filters?.map((one) => one.filter) ?? null, nameReadable: named && fieldAccessIn(sight, primary) !== 'hidden' };
  if (!page.draft) return seen;
  const base = linkSight(reader, who, { via: 'base' }, tableId);
  return base && { recordFilters: openInBoth(seen.recordFilters, base.recordFilters), nameReadable: seen.nameReadable && base.nameReadable };
}

/** Tables whose records can appear in the page's link and lookup fields. Any other table stays closed, also when asked for by ID. */
export function linkedTables(reader: Reader, page: Pick<OpenPage, 'sources'>): ReadonlySet<Id<'table'>> {
  const found = new Set<Id<'table'>>();
  const seen = new Set<Id<'field'>>();
  const follow = (tableId: Id<'table'>, fieldId: Id<'field'>): void => {
    if (seen.has(fieldId)) return;
    seen.add(fieldId);
    const field = fieldOf(reader, tableId, fieldId);
    if (field?.type === 'link') found.add((field.options as Options<'link'>).tableId);
    if (field?.type === 'lookup') {
      const { linkFieldId, targetFieldId } = field.options as Options<'lookup'>;
      const link = fieldOf(reader, tableId, linkFieldId);
      if (link?.type !== 'link') return;
      const target = (link.options as Options<'link'>).tableId;
      found.add(target);
      follow(target, targetFieldId);
    }
  };
  for (const source of page.sources) for (const fieldId of source.fields.keys()) follow(source.tableId, fieldId);
  return found;
}
const fieldOf = (reader: Reader, tableId: Id<'table'>, fieldId: Id<'field'>): AccessField | undefined => reader.liveFields(tableId).find((field) => field.id === fieldId);
