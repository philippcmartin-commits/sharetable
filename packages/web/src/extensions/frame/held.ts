import { settingsFor } from '@sharetable/shared';
import type { BaseDescription, Change, ExtensionManifest, ExtensionUse, FieldDescription, FilterGroup, Id, PageConfig, PageSource, PageView, TableDescription } from '@sharetable/shared';
import type { ChosenField, Surroundings } from '@sharetable/extension-kit/host';
import { lookOf } from '../../fields/look.ts';
import { isWritable } from '../../fields/fieldTypes.ts';
import { PLAIN, tableOnPage } from '../../interfaces/records/pageRecords.ts';
import { conditionsIn } from '../../table/viewConfig.ts';

/** What only the app can hold an extension to: in a base the server knows nothing of its place there. */
interface Rules {
  filter: FilterGroup | null; sort: PageSource['sort'];
  /** Which records a link field may be given, by the ID of the field. null: none, until somebody says which ones. */ choices: ReadonlyMap<string, { tableId: Id<'table'>; filter: FilterGroup | null }>;
}
/** One table that an extension gets at its place, and how far it gets it. */
export interface Held {
  /** On a page the door of this table, so the server holds every request to the page. */ base: BaseDescription; table: TableDescription;
  /** By key of the manifest. */ fields: Readonly<Record<string, readonly FieldDescription[]>>;
  /** IDs of the fields that it may write. */ editable: ReadonlySet<string>; may: readonly Change[];
  /** null: the server does it. */ rules: Rules | null;
}
/** By key of the manifest. A table that is missing is empty for the extension. */
export type AllHeld = Readonly<Record<string, Held>>;

type ExtensionPage = Extract<PageConfig, { type: 'extension' }>;
type Source = ExtensionUse['sources'][number];

/** Only what the place names, and of that only what this person may do anyway. */
function heldFrom(base: BaseDescription, table: TableDescription, { source, fields: chosen }: Source, rules: Rules | null): Held {
  const byId = new Map(table.fields.map((field) => [field.id, field]));
  const shown = new Map(source.fields.flatMap(({ fieldId, shown: isShown, editable }) => { const field = byId.get(fieldId); return field && isShown ? [[fieldId, { field, editable }] as const] : []; }));
  const fields = Object.fromEntries(Object.entries(chosen).map(([key, ids]) => [key, ids.flatMap((id) => { const one = shown.get(id); return one ? [one.field] : []; })]));
  const named = new Set(Object.values(fields).flat().map(({ id }) => id));
  const editable = new Set([...shown.values()].filter((one) => one.editable && isWritable(one.field) && named.has(one.field.id)).map(({ field }) => field.id));
  const has = (permission: 'record.create' | 'record.update' | 'record.delete'): boolean => table.permissions.includes(permission);
  const allowed: Record<Change, boolean> = { create: source.allowCreate && has('record.create'), update: editable.size > 0 && has('record.update'), delete: source.allowDelete && has('record.delete') };
  const may = (Object.keys(allowed) as Change[]).filter((change) => allowed[change]);
  return { base, table, fields, editable, may, rules };
}

/** On a page. The place in `sources` is the part of the page that every request names. */
export function heldOnPage(page: PageView, config: ExtensionPage, isDraft: boolean): AllHeld {
  return Object.fromEntries(config.sources.flatMap((one, item) => {
    const records = tableOnPage({ page, isDraft, item, name: page.name, source: one.source, looks: PLAIN });
    return records ? [[one.key, heldFrom(records.base, records.table, one, null)]] : [];
  }));
}
/** In a base, with the rights that the person has there. A condition that they can't see all of closes the table: without it there would be more records. */
export function heldInBase(base: BaseDescription, { sources }: Pick<ExtensionUse, 'sources'>): AllHeld {
  return Object.fromEntries(sources.flatMap((one) => {
    const table = base.tables.find(({ id }) => id === one.source.tableId);
    if (!table?.permissions.includes('record.read') || !conditionsIn(one.source.filter).every(({ fieldId }) => table.fields.some(({ id }) => id === fieldId))) return [];
    const choices = new Map(one.source.fields.flatMap(({ fieldId, linkChoices }) => {
      const field = table.fields.find(({ id }) => id === fieldId);
      return field?.type === 'link' ? [[fieldId as string, { tableId: field.options.tableId, filter: linkChoices }] as const] : [];
    }));
    return [[one.key, heldFrom(base, table, one, { filter: one.source.filter, sort: one.source.sort, choices })]];
  }));
}

const chosenField = (field: FieldDescription, { base, editable }: Held): ChosenField => ({
  id: field.id, name: field.name, type: field.type, look: lookOf(field, base), editable: editable.has(field.id),
  ...(field.type === 'singleSelect' || field.type === 'multiSelect' ? { options: field.options.options } : {}),
});
/** What the frame is told. */
export function surroundingsOf(held: AllHeld, manifest: ExtensionManifest, more: Omit<Surroundings, 'tables'>): Surroundings {
  return {
    ...more, settings: settingsFor(manifest, more.settings),
    tables: Object.fromEntries(Object.entries(held).map(([key, one]) => [key, {
      name: one.table.name, may: one.may, fields: Object.fromEntries(Object.entries(one.fields).map(([need, fields]) => [need, fields.map((field) => chosenField(field, one))])),
    }])),
  };
}
/** Lists in the frame are made of these. If something here changes, the extension begins anew; everything else it is told while it runs. */
export const shapeOf = (held: AllHeld): string => JSON.stringify(
  Object.entries(held).map(([key, { base, table, fields }]) => [key, base.id, table.id, Object.entries(fields).map(([need, all]) => [need, all.map(({ id, type }) => [id, type])])]));
