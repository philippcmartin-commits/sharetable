import type { CoveredTable, Field, Id } from '@sharetable/shared';
import type { AccessField } from '../data/access/rows.ts';
import { rightsAt } from './decide.ts';
import { linkedTables } from './links.ts';
import { publishedSources } from './page.ts';
import type { Reader } from './reader.ts';
import { fieldAccessIn } from './sight.ts';
import type { Sight } from './sight.ts';
import { rulesOnPage } from './table.ts';
import type { Who } from './who.ts';

/** `totals`: shown fields that are worked out from records this person doesn't see all of. */
interface Covered { tableId: Id<'table'>; sees: 'all' | 'some' | 'none'; as: 'records' | 'names'; totals: Id<'field'>[] }

/**
 * What somebody sees of each table on the published pages of an interface, by the same rules as a request through these pages. For whoever shares it, so
 * that nobody takes a table for limited that isn't. `pageId`: only what this page shows. Pages can limit more by their own filter; that is not a rule and not told here.
 */
export function coveredTables(reader: Reader, who: Who, interfaceId: Id<'interface'>, pageId?: Id<'page'>): Covered[] {
  const rights = rightsAt(reader, who, { level: 'interface', id: interfaceId });
  if (!rights?.has('record.read')) return [];
  const sources = publishedSources(reader, interfaceId, pageId);
  const sights = new Map<Id<'table'>, Sight>();
  const sightAt = (id: Id<'table'>): Sight => { const sight = sights.get(id) ?? rulesOnPage(reader, who, rights, id); sights.set(id, sight); return sight; };
  const sees = (id: Id<'table'>): Covered['sees'] => { const { filters } = sightAt(id); return filters === null ? 'all' : filters.length === 0 ? 'none' : 'some'; };

  const shown = new Map<Id<'table'>, Set<Id<'field'>>>();
  for (const { tableId, read, fields } of sources) {
    if (!read || !reader.livePlace({ level: 'table', id: tableId })) continue;
    const own = shown.get(tableId) ?? new Set();
    for (const [id, field] of fields) if (field.shown && fieldAccessIn(sightAt(tableId), id) !== 'hidden') own.add(id);
    shown.set(tableId, own);
  }
  const totals = (tableId: Id<'table'>, own: ReadonlySet<Id<'field'>>): Id<'field'>[] =>
    reader.liveFields(tableId).filter((field) => own.has(field.id) && [...drawsOn(reader, field)].some((id) => sees(id) !== 'all')).map((field) => field.id);
  const named = [...linkedTables(reader, { sources })].filter((id) => !shown.has(id) && reader.livePlace({ level: 'table', id }));
  return [
    ...[...shown].map(([tableId, own]): Covered => ({ tableId, sees: sees(tableId), as: 'records', totals: totals(tableId, own) })),
    ...named.map((tableId): Covered => ({ tableId, sees: sees(tableId), as: 'names', totals: [] })),
  ];
}

/** For whoever asks: names only of what they can open themselves. `hasRule`: whether a limit can't be set there because one is there already. */
export function toldTo(reader: Reader, asker: Who, tables: readonly Covered[], hasRule: (tableId: Id<'table'>, sees: Covered['sees']) => boolean): CoveredTable[] {
  return tables.map(({ tableId, sees, as, totals }) => {
    const known = rightsAt(reader, asker, { level: 'table', id: tableId });
    const open = known?.open === true;
    const name = open ? reader.store.nameOf({ level: 'table', id: tableId }) : null;
    return { tableId, name, sees, as, totals: open ? totals.map((id) => reader.store.fieldName(id)) : [], fixed: hasRule(tableId, sees) || known?.has('access.manage') !== true };
  });
}

const STORED: ReadonlySet<Field['type']> = new Set(['formula', 'rollup', 'count']);
/** Tables whose records a computed field takes in whole. A lookup by itself is cut for each reader, but what is worked out from one isn't. */
function drawsOn(reader: Reader, field: AccessField): ReadonlySet<Id<'table'>> {
  const found = new Set<Id<'table'>>();
  const seen = new Set<string>();
  const follow = (one: AccessField, stored: boolean): void => {
    if (seen.has(`${one.id} ${stored}`)) return;
    seen.add(`${one.id} ${stored}`);
    if (one.type === 'link') { if (stored) found.add((one.options as Extract<Field, { type: 'link' }>['options']).tableId); return; }
    if (one.type !== 'lookup' && !STORED.has(one.type)) return;
    for (const id of JSON.stringify(one.options).match(/fld[A-Za-z0-9]{14}/g) ?? []) {
      const next = reader.store.field(id as Id<'field'>);
      if (next && !next.inTrash) follow(next, stored || STORED.has(one.type));
    }
  };
  follow(field, false);
  return found;
}
