import type { CreateSync, Id } from '@sharetable/shared';
import type { Source } from '../otherBase.ts';
import { newDraft, offeredFields, problemAt, wishFrom } from './draft.ts';
import type { Offered, SyncDraft } from './draft.ts';

type TableId = Id<'table'>;
/** A table with what was chosen of it. */
export interface Wanted { source: Source; fields: readonly Offered[]; draft: SyncDraft }
/** Linked tables that come along, each with a sync of its own. null: chosen, but it can't be brought yet, because it loads or a right is missing. */
export type Along = ReadonlyMap<TableId, Wanted | null>;
export function wantedOf(source: Source): Wanted {
  const fields = offeredFields(source.table, source.offer);
  return { source, fields, draft: newDraft(fields, source.table.primaryFieldId) };
}

export interface Linked { tableId: TableId; name: string; /** The chosen fields that lead there. */ by: string[]; /** See `SyncOfferLink`. */ copy: 'on' | 'paused' | 'another' | null }
/** The tables that the chosen links lead to, each once. A link inside the table itself always stays one, so there is nothing to choose. */
export function linkedTables({ source, fields, draft }: Wanted): Linked[] {
  const found = new Map<TableId, Linked>();
  for (const { id, name, link } of fields) {
    if (!draft.chosen.has(id) || !link?.tableId || link.tableId === source.table.id) continue;
    const table = source.base.tables.find((one) => one.id === link.tableId);
    if (!table) continue;
    const linked = found.get(table.id) ?? { tableId: table.id, name: table.name, by: [], copy: link.copy };
    linked.by.push(name);
    found.set(table.id, linked);
  }
  return [...found.values()];
}
/** One whose copy this person keeps already can't come a second time. */
export const canBring = ({ copy }: Linked): boolean => copy === null || copy === 'another';
/** Only what a chosen link still leads to. Taking a link out again takes its table out too. */
export function broughtBy(main: Wanted, along: Along): Along {
  const able = new Set(linkedTables(main).filter(canBring).map(({ tableId }) => tableId));
  return new Map([...along].filter(([id]) => able.has(id)));
}
/** The fields as they are once these tables come along: links to them are real ones, which can go back. */
export const withLinks = (fields: readonly Offered[], coming: ReadonlySet<TableId>): Offered[] => fields.map((field) => (
  field.how === 'names' && field.link?.tableId && coming.has(field.link.tableId) ? { ...field, how: 'link', type: 'link', canGoBack: true, mayGoBack: field.link.mayGoBack } : field));

/** Everything that is made with one click: the table itself first. Links between the tables count for each of them. */
export function together(main: Wanted, along: Along): Wanted[] {
  const all = [main, ...[...broughtBy(main, along).values()].filter((one) => one !== null)];
  const coming = new Set(all.map(({ source }) => source.table.id));
  return all.map((one) => ({ ...one, fields: withLinks(one.fields, coming) }));
}
/** The first table that something is still missing for. `text` null: it isn't loaded, or it can't come along at all. */
export function problemAlong(main: Wanted, along: Along): { tableId: TableId; text: string | null } | null {
  for (const [tableId, wanted] of broughtBy(main, along)) {
    if (!wanted) return { tableId, text: null };
    const { draft, fields, source } = wanted;
    const text = (['fields', 'records', 'ways'] as const).map((step) => problemAt(step, draft, fields, source.table.primaryFieldId)).find((one) => one !== null);
    if (text) return { tableId, text };
  }
  return null;
}
export const alongWishes = (others: readonly Wanted[]): NonNullable<CreateSync['along']> => others.map(({ source, fields, draft }) => ({ sourceTableId: source.table.id, ...wishFrom(draft, fields) }));
