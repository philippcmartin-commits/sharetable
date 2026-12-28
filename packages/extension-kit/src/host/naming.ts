import { isGroup, settingsFor } from '@sharetable/shared';
import type { CellLook, Change, ExtensionManifest, FrameCondition, FrameField, FrameQuery, FrameRecord, FrameSurroundings, Group, ReadCell } from '@sharetable/shared';
import type { ChosenField, HostCondition, HostGroup, HostQuery, Surroundings } from './given.ts';

/** What the frame asked for isn't there or not allowed. Its text goes back to the extension. */
export class Refused extends Error {}

/** Copied by name, so that nothing gets in that somebody adds to a look one day. */
const PARTS = ['as', 'rich', 'precision', 'symbol', 'format', 'max', 'timeZone', 'hour12', 'label', 'color'] as const;
const lookFor = (look: CellLook): CellLook => Object.fromEntries(PARTS.flatMap((part) => (part in look ? [[part, look[part as keyof CellLook]]] : []))) as unknown as CellLook;
const fieldFor = (handle: string, { name, type, look, options, editable }: ChosenField): FrameField => ({
  handle, name, type, look: lookFor(look), options: (options ?? []).map((option) => ({ id: option.id, name: option.name, color: option.color })), editable,
});

/** Where a file can be fetched is for the app only. The frame couldn't load it, and needn't know it. */
const withoutAddresses = (value: ReadCell): ReadCell => (Array.isArray(value) ? value.map((item: unknown) => {
  if (typeof item !== 'object' || item === null) return item;
  if ('filename' in item) return { ...item, url: '' };
  return 'linkedRecordId' in item && 'value' in item ? { ...item, value: withoutAddresses(item.value as ReadCell) } : item;
}) as ReadCell : value);

interface Named { ids: Map<string, ChosenField>; may: ReadonlySet<Change> }
/** Between the names of the frame and IDs. Maps and no objects: a handle can be a word that every object knows. */
export class Naming {
  readonly #manifest: ExtensionManifest;
  readonly #tables = new Map<string, Named>();
  readonly surroundings: FrameSurroundings;

  constructor(manifest: ExtensionManifest, { tables, settings, person, theme, timeZone }: Surroundings) {
    this.#manifest = manifest;
    this.surroundings = {
      settings: settingsFor(manifest, settings), person: { id: person.id, name: person.name }, theme, timeZone,
      tables: this.#manifest.needs.tables.map(({ key, label, fields, may }) => {
        const chosen = Object.hasOwn(tables, key) ? tables[key] : undefined;
        const ids = new Map(chosen ? fields.flatMap((need) => {
          const own = Object.hasOwn(chosen.fields, need.key) ? chosen.fields[need.key] ?? [] : [];
          return need.many ? own.slice(0, 1000).map((field, index) => [`${need.key}/${index}`, field] as const) : own.slice(0, 1).map((field) => [need.key, field] as const);
        }) : []);
        // Never more than the author asked for, even if more was allowed.
        const allowed = new Set(may.filter((change) => chosen?.may.includes(change)));
        this.#tables.set(key, { ids, may: allowed });
        return { key, name: chosen?.name ?? label, may: [...allowed], fields: [...ids].map(([handle, field]) => fieldFor(handle, { ...field, editable: field.editable && (allowed.has('update') || allowed.has('create')) })) };
      }),
    };
  }
  #table(key: string): Named {
    const found = this.#tables.get(key);
    if (!found) throw new Refused(`There is no table "${key}"`);
    return found;
  }
  #field(table: string, handle: string): ChosenField {
    const found = this.#table(table).ids.get(handle);
    if (!found) throw new Refused(`"${table}" has no field "${handle}"`);
    return found;
  }
  /** Fails if this change isn't allowed on this table. */
  check(table: string, change: Change): void {
    if (!this.#table(table).may.has(change)) throw new Refused(`This place does not let the extension ${change} records of "${table}"`);
  }
  query(table: string, { filter, sort, search, limit }: FrameQuery): HostQuery {
    const condition = ({ field, operator, value }: FrameCondition): HostCondition => ({ fieldId: this.#field(table, field).id, operator, ...(value === undefined ? {} : { value }) });
    const group = ({ match, items }: Group<FrameCondition>): HostGroup => ({ match, items: items.map((item) => (isGroup(item) ? group(item) : condition(item))) });
    this.#table(table);
    return { filter: filter && group(filter), sort: sort.map(({ field, direction }) => ({ fieldId: this.#field(table, field).id, direction })), search, limit };
  }
  /** The ID of a field that was chosen. Fails for every other. */
  fieldId(table: string, handle: string): string { return this.#field(table, handle).id; }
  /** Values to write, by ID of the field. */
  values(table: string, fields: Readonly<Record<string, unknown>>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(fields).map(([handle, value]) => {
      const field = this.#field(table, handle);
      if (!field.editable) throw new Refused(`"${handle}" can not be changed here`);
      return [field.id, value];
    }));
  }
  /** Only values of fields that were chosen, whatever the record brings along. */
  record(table: string, { id, fields }: { id: string; fields: Readonly<Record<string, ReadCell>> }): FrameRecord {
    return { id, fields: Object.fromEntries([...this.#table(table).ids].map(([handle, field]) => [handle, Object.hasOwn(fields, field.id) ? withoutAddresses(fields[field.id] ?? null) : null])) };
  }
}
