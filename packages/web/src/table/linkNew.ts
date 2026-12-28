import { list, t, tCount } from '@sharetable/shared';
import type { FieldDescription, Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { isBehindPage } from '../api/door.ts';
import { isNew } from '../fields/newItems.ts';
import type { Home } from '../state/homes.ts';
import type { Send } from './Changes.ts';

/** Saves a link field in which some of the records only have a name. They are made in the same request, so there is never one without its link. */
export function linkNew({ base, table }: Home, field: FieldDescription): Send {
  const target = field.type === 'link' ? base.tables.find(({ id }) => id === field.options.tableId) : undefined;
  // Behind a page nothing comes back from the trash, and without the right to delete the new record stays too. Then only the link is taken back.
  const canRemove = !isBehindPage(base.id) && target?.permissions.includes('record.delete') === true;
  return async ({ id, fields, ifRevision }) => {
    const links = (fields[field.id] as (string | { id: string } | { name: string })[]).map((one) => (typeof one === 'string' ? { id: one as Id<'record'> } : isNew(one) ? { name: one.name } : { id: (one as { id: Id<'record'> }).id }));
    const { created = [], ...answer } = await call('linkNewRecords', { params: { baseId: base.id, tableId: table.id, recordId: id, fieldId: field.id }, body: { links, ...(ifRevision === undefined ? {} : { ifRevision }) } });
    return { ...answer, also: target && canRemove && created.length > 0 ? { kind: 'remove', ids: created, tableId: target.id } : undefined };
  };
}
/** Said afterwards, because the new record is in a table that isn't on the screen. */
export function saidOfNew({ base }: Home, field: FieldDescription, names: readonly string[]): string {
  const target = field.type === 'link' && !isBehindPage(base.id) ? base.tables.find(({ id }) => id === field.options.tableId) : undefined;
  const values = { names: list(names) };
  return target ? tCount(names.length, '{names} is a new record in {table}', '{names} are new records in {table}', { ...values, table: target.name })
    : tCount(names.length, '{names} is a new record', '{names} are new records', values);
}
