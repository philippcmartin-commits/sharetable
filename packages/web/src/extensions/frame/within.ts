import { t } from '@sharetable/shared';
import type { ApiRecord, FilterGroup, Id } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { requestList } from '../../table/listRequest.ts';
import { askedFilter } from '../../table/viewConfig.ts';
import { itemsOf } from '../../fields/look.ts';
import type { Held } from './held.ts';
import { NotHere } from './words.ts';

type RecordId = Id<'record'>;
const RECORD = /^rec[A-Za-z0-9]{14}$/;
/** So many neighbours come along when several are asked for: what somebody chose together often stands together. */
const NEIGHBOURS = 100;

/** Those of these records that meet the conditions now. The server says it, because only it has all values. */
async function meeting(baseId: Id<'base'>, tableId: Id<'table'>, filter: FilterGroup, ids: readonly string[]): Promise<Set<string>> {
  const [found, left] = [new Set<string>(), new Set(ids)];
  let list: string | undefined;
  for (const id of ids) {
    if (!left.has(id)) continue;
    const { head, records } = await requestList({ baseId, tableId }, { ask: { filter: askedFilter(filter), fields: [], sort: [], group: [], summaries: [] }, part: null },
      { start: 0, size: left.size === 1 ? 1 : NEIGHBOURS, near: { id: id as RecordId, lead: 0 }, ...(list === undefined ? {} : { replaces: list }) });
    list = head?.list;
    for (const record of records) if (record && left.delete(record.id)) found.add(record.id);
    left.delete(id);
  }
  return found;
}
const isOpen = (filter: FilterGroup | null): boolean => filter === null || filter.items.length === 0;

/** Fails if one of these isn't a record that the place shows. An extension can remember an ID, or make one up. */
export async function needWithin({ base, table, rules }: Held, ids: readonly string[]): Promise<void> {
  if (!rules?.filter || isOpen(rules.filter)) return;
  const inside = await meeting(base.id, table.id, rules.filter, ids);
  if (ids.some((id) => !inside.has(id))) throw new NotHere(t('There is no such record here'));
}

interface Written { /** null: a new record. */ id: string | null; fields: Readonly<Record<string, unknown>> }
/** Fails if a link field gets a record that the place doesn't offer. What it has already may stay, as on a page. */
export async function needChoices({ base, table, rules }: Held, written: readonly Written[], confirmed: (id: string) => ApiRecord | undefined): Promise<void> {
  for (const [fieldId, { tableId, filter }] of rules?.choices ?? []) {
    if (filter !== null && isOpen(filter)) continue;
    const wanted = new Map<string, Written[]>();
    for (const one of written) {
      const value = Object.hasOwn(one.fields, fieldId) ? one.fields[fieldId] : null;
      for (const id of linkedIn(value)) wanted.set(id, [...wanted.get(id) ?? [], one]);
    }
    if (wanted.size === 0) continue;
    const offered = filter === null ? new Set<string>() : await meeting(base.id, tableId, filter, [...wanted.keys()]);
    for (const [linked, places] of wanted) {
      if (offered.has(linked)) continue;
      for (const { id } of places) if (id === null || !(await linkedNow(id, fieldId)).includes(linked)) throw new NotHere(t('This record can not be chosen here'));
    }
  }
  async function linkedNow(id: string, fieldId: string): Promise<string[]> {
    const known = confirmed(id);
    const record = known && fieldId in known.fields ? known : await call('readRecord', { params: { baseId: base.id, tableId: table.id, recordId: id } });
    return itemsOf(record.fields[fieldId] as Parameters<typeof itemsOf>[0]).flatMap((item) => (typeof item === 'object' && item !== null && 'id' in item ? [String(item.id)] : []));
  }
}
/** As the server takes them: IDs, or objects with one. Anything else is refused here, so that nothing is let through that wasn't looked at. */
function linkedIn(value: unknown): string[] {
  if (value === null) return [];
  return (Array.isArray(value) ? value : [value]).map((one: unknown) => {
    const id = typeof one === 'object' && one !== null && 'id' in one ? one.id : one;
    if (typeof id !== 'string' || !RECORD.test(id)) throw new NotHere(t('A link needs the IDs of records'));
    return id;
  });
}
