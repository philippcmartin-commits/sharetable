import type { Field, FilterGroup, Id, LookupItem, ReadCell, StoredCell, StoredRecord, TableAccess } from '@toastable/shared';
import { addressesOn } from '../calculation/addresses.ts';
import { cellOf, isEmptyCell, itemsOf, shownField } from '../cells/context.ts';
import { cellText } from '../cells/text.ts';
import type { FilterContext } from '../filter/compile.ts';
import type { Gate, LinkSight } from '../gate.ts';
import { primaryOf } from '../memory/names.ts';
import type { BaseSchema } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { Sight } from '../records/sight.ts';

type RecordId = Id<'record'>;

/**
 * What one person sees of records: which rows, and of links and lookups only the part that leads to visible records.
 * Everything a person chooses, such as filter, sort and search, and everything that is sent reads cells with `see` and `context`.
 * Rollups, counts and formulas are stored once for everyone and are shown as they are (decision 002).
 */
export class Eyes {
  readonly stage: Reading;
  /** For compileFilter, sortKey, cellText and readCell. Names of linked records are empty where the person can't read them. */ readonly context: FilterContext;
  readonly #gate: Gate;
  readonly #sight: Sight;
  readonly #linked = new Map<RecordId, boolean>();
  readonly #names = new Map<RecordId, string>();
  readonly #addresses = new Map<Id<'table'>, ReturnType<typeof addressesOn>>();

  constructor(stage: Reading, gate: Gate) {
    this.stage = stage;
    this.#gate = gate;
    this.#sight = new Sight(stage, gate);
    this.context = {
      ...stage.context, userId: gate.userId, get usersInMyGroups() { return gate.usersInMyGroups; }, nowMs: stage.nowMs,
      linkName: (id) => this.#nameOf(id), see: (record, field) => this.see(record, field),
    };
  }

  get door(): Gate['door'] { return this.#gate.door; }
  access(tableId: Id<'table'>): TableAccess { return this.#gate.table(tableId); }
  /** What the buttons of the page open for this record. undefined: there are none. */
  addresses(record: StoredRecord): Record<string, ReadCell> | undefined {
    let of = this.#addresses.get(record.tableId);
    if (of === undefined) this.#addresses.set(record.tableId, of = addressesOn(this.stage, this.access(record.tableId)));
    return of?.(record);
  }
  /** Fields that a condition of the page hides for this record. undefined: there is none that has to be worked out here. */
  hides(record: StoredRecord): Id<'field'>[] | undefined { return this.#sight.hides(record); }
  withheld(record: StoredRecord): readonly Id<'field'>[] { return this.#sight.withheld(record); }
  /** As a row of its own table. Record rules and the filter of the door read full values. */
  row(record: StoredRecord): boolean { return this.#sight.row(record); }
  /** As a link in another record. A missing record, or one in the trash, is not visible either. */
  linked(tableId: Id<'table'>, id: RecordId): boolean {
    let visible = this.#linked.get(id);
    if (visible === undefined) {
      const record = this.stage.record(tableId, id);
      this.#linked.set(id, visible = record !== undefined && this.#sight.link(record));
    }
    return visible;
  }

  /** The cell without hidden records, and null where it is withheld. The same object as the stored cell if nothing is hidden. */
  see(record: StoredRecord, field: Field): StoredCell {
    const cell = cellOf(record, field);
    if (cell !== null && this.withheld(record).includes(field.id)) return null;
    if (cell === null || (field.type !== 'link' && field.type !== 'lookup')) return cell;
    return field.type === 'link' ? this.#links(field.options.tableId, cell as RecordId[]) : this.lookup(field, cell);
  }
  /** Any value this lookup has or had. Items from hidden records are left out, also those further along a chain of lookups. */
  lookup(field: Extract<Field, { type: 'lookup' }>, cell: StoredCell): StoredCell {
    const { fields } = this.stage.schema;
    const link = fields.get(field.options.linkFieldId);
    const target = fields.get(field.options.targetFieldId);
    if (link?.type !== 'link' || !target || target.type === 'button' || !shownField(field, this.context) || !Array.isArray(cell)) return null;
    const items = cell as LookupItem[];
    const seen = items.flatMap((item) => (this.linked(link.options.tableId, item.recordId) ? this.#item(link.options.tableId, target, item) ?? [] : []));
    return seen.length === items.length && seen.every((item, index) => item === items[index]) ? cell : seen;
  }
  #item(tableId: Id<'table'>, target: Field, item: LookupItem): LookupItem | null {
    // What a condition closes at its own record is closed here, too.
    const from = this.access(tableId).withholds ? this.stage.record(tableId, item.recordId) : undefined;
    if (from && this.withheld(from).includes(target.id)) return null;
    if (target.type === 'link') {
      const ids = [item.value].flat() as RecordId[];
      const seen = this.#links(target.options.tableId, ids);
      return seen === ids ? item : seen.length === 0 ? null : { ...item, value: seen };
    }
    if (target.type !== 'lookup') return item;
    // The stored item doesn't say which records its values come from, so they are read again from the record in between.
    const between = this.stage.record(tableId, item.recordId);
    if (!between) return null;
    const seen = this.see(between, target);
    if (seen === cellOf(between, target)) return item;
    return isEmptyCell(seen) ? null : { ...item, value: itemsOf(target, seen) };
  }
  #links(tableId: Id<'table'>, ids: RecordId[]): RecordId[] {
    return ids.every((id) => this.linked(tableId, id)) ? ids : ids.filter((id) => this.linked(tableId, id));
  }

  #nameOf(id: RecordId): string {
    const known = this.#names.get(id);
    if (known !== undefined) return known;
    const record = this.stage.find(id);
    const primary = record && primaryOf(this.stage, record.tableId);
    if (!record || !primary || !this.#sight.linkNames(record.tableId) || !this.linked(record.tableId, id) || this.withheld(record).includes(primary.id)) return '';
    const name = cellText(primary, cellOf(record, primary), this.context);
    this.#names.set(id, name);
    return name;
  }
}

/** Tables whose records decide what is seen of this field: linked tables, and those behind a chain of lookups. */
export function tablesBehind(schema: BaseSchema, field: Field, found: Set<Id<'table'>> = new Set(), seen: Set<Id<'field'>> = new Set()): Set<Id<'table'>> {
  if (seen.has(field.id)) return found;
  seen.add(field.id);
  const follow = (id: Id<'field'>): void => { const next = schema.fields.get(id); if (next) tablesBehind(schema, next, found, seen); };
  if (field.type === 'link') found.add(field.options.tableId);
  if (field.type === 'lookup') { follow(field.options.linkFieldId); follow(field.options.targetFieldId); }
  return found;
}
/** What the rules leave of the tables behind these fields. Two requests with the same answer see links and lookups alike. */
export const linkRules = (schema: BaseSchema, gate: Gate, fields: Iterable<Field>): [Id<'table'>, LinkSight | null][] => {
  const tables = new Set<Id<'table'>>();
  for (const field of fields) tablesBehind(schema, field, tables);
  return [...tables].sort().map((id) => [id, gate.asLinks(id)]);
};
/** Rules of the table itself. */
export const rowRules = ({ recordFilters, doorFilter, doorShowing, withholds }: TableAccess): unknown[] => [recordFilters, doorFilter, ...(withholds ? [doorShowing] : [])];
