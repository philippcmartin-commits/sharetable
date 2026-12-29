import { fieldsInFilter, workedAs } from '@toastable/shared';
import type { DependencyItem, Field, FieldRole, Id } from '@toastable/shared';
import type { BaseSchema } from '../memory/schema.ts';
import type { NamesRule } from '../syncs/names/rows.ts';
import { namedIn } from '../structure/reach.ts';
import type { Asking, FieldId, Use } from './uses.ts';

type Threads = ReadonlyMap<FieldId, ReadonlySet<FieldRole>>;
/** How the fields of a base hang together. `makes`: what each one is made of, also what is gone. `feeds`: the same from the other end. */
interface FieldWeb { makes: ReadonlyMap<FieldId, Threads>; feeds: ReadonlyMap<FieldId, Threads> }

/** Once for the whole base, because every step further along needs it again. */
export function webOf(schema: BaseSchema, followed: readonly Pick<NamesRule, 'fieldId' | 'namesId'>[]): FieldWeb {
  const web = { makes: new Map<FieldId, Map<FieldId, Set<FieldRole>>>(), feeds: new Map<FieldId, Map<FieldId, Set<FieldRole>>>() };
  const tie = (side: keyof typeof web, from: FieldId, to: FieldId, role: FieldRole): void => {
    const threads = web[side].get(from) ?? new Map<FieldId, Set<FieldRole>>();
    web[side].set(from, threads.set(to, (threads.get(to) ?? new Set()).add(role)));
  };
  const both = (field: FieldId, of: FieldId, role: FieldRole): void => { tie('makes', field, of, role); tie('feeds', of, field, role); };
  for (const field of schema.fields.values()) {
    for (const [role, id] of madeOf(field, (tableId) => schema.tables.get(tableId)?.primaryFieldId ?? null)) both(field.id, id, role);
  }
  for (const { fieldId, namesId } of followed) both(fieldId, namesId, 'followedNames');
  return web;
}
function madeOf(one: Field, primaryOf: (id: Id<'table'>) => FieldId | null): [FieldRole, FieldId][] {
  const field = workedAs(one);
  switch (field.type) {
    case 'formula': return formulaFields(field).map((id) => ['formula', id]);
    case 'lookup': case 'rollup': case 'count': {
      const { linkFieldId, filter } = field.options;
      return [['link', linkFieldId], ...(field.type === 'count' ? [] : [['target', field.options.targetFieldId]] as [FieldRole, FieldId][]), ...[...filter ? fieldsInFilter(filter) : []].map((id): [FieldRole, FieldId] => ['condition', id])];
    }
    case 'modifiedTime': case 'modifiedBy': return namedIn(field).map((id) => ['watched', id]);
    case 'link': {
      const found: [FieldRole, FieldId | null][] = [['linkedName', primaryOf(field.options.tableId)], ['otherSide', field.options.reverseFieldId]];
      return found.filter((one): one is [FieldRole, FieldId] => one[1] !== null);
    }
    default: return [];
  }
}
/** One with a mistake in it can't be taken apart, but its fields are written as IDs all the same. */
function formulaFields(field: Extract<Field, { type: 'formula' }>): FieldId[] {
  const found = namedIn(field);
  return found.length > 0 ? found : [...field.options.formula.matchAll(/\{(fld[A-Za-z0-9]{14})\}/g)].map(([, id]) => id as FieldId);
}

/** Other fields of the base in both directions, and the table whose records the field names. */
export function fieldUses({ schema, seen }: Asking, web: FieldWeb, wanted: ReadonlySet<FieldId>): Use[] {
  const itemOf = (id: FieldId, roles: ReadonlySet<FieldRole>): DependencyItem | null => {
    const field = seen(id);
    return field ? { kind: 'field', id, name: field.name, type: field.type, table: tableOf(schema, field.tableId), roles: [...roles], more: false } : null;
  };
  // What is gone is in no order any more, so it comes last.
  const order = new Map([...schema.fields.keys()].map((id, index) => [id, index]));
  const along = (threads: Threads | undefined): [FieldId, ReadonlySet<FieldRole>][] => [...threads ?? []].sort(([a], [b]) => (order.get(a) ?? order.size) - (order.get(b) ?? order.size));
  return [...wanted].flatMap((fieldId): Use[] => {
    const field = schema.fields.get(fieldId);
    const table = field && schema.tables.get(field.tableId);
    return [
      ...(table?.primaryFieldId === fieldId ? [{ fieldId, way: 'usedBy', kind: 'table', item: { kind: 'table', id: table.id, name: table.name } } as const] : []),
      ...along(web.feeds.get(fieldId)).map(([id, roles]): Use => ({ fieldId, way: 'usedBy', kind: 'field', item: itemOf(id, roles) })),
      ...along(web.makes.get(fieldId)).map(([id, roles]): Use => ({ fieldId, way: 'uses', kind: 'field', item: itemOf(id, roles) })),
    ];
  });
}
export const tableOf = (schema: BaseSchema, id: Id<'table'>): { id: Id<'table'>; name: string } => ({ id, name: schema.tables.get(id)?.name ?? '' });
