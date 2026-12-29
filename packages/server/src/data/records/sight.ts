import type { FieldAccess, FilterGroup, Id, Permission, StoredRecord, TableAccess } from '@toastable/shared';
import { compileFilter } from '../filter/compile.ts';
import type { FilterContext, Matcher } from '../filter/compile.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema, LinkField } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { hiddenBy } from '../query/hiddenBy.ts';

/** Whether a new record can be linked to this one without taking it away from another. */
export function freeIn(schema: BaseSchema, field: LinkField): (record: StoredRecord) => boolean {
  const reverse = field.options.reverseFieldId ? schema.fields.get(field.options.reverseFieldId) : undefined;
  if (reverse?.type !== 'link' || !reverse.options.single) return () => true;
  return (record) => ((record.cells[reverse.id] ?? []) as unknown[]).length === 0;
}

/**
 * What the acting person sees, judged by the records as they are now, inside a transaction with its changes.
 * The filters of access rules read full values, not the reduced ones the person gets to see.
 */
export class Sight {
  readonly #gate: Gate;
  readonly #stage: Pick<Reading, 'context' | 'nowMs'>;
  readonly #context: FilterContext;
  readonly #schema: BaseSchema;
  readonly #rows = new Map<Id<'table'>, Matcher>();
  readonly #links = new Map<Id<'table'>, Matcher>();
  readonly #offers = new Map<Id<'field'>, Matcher>();
  readonly #hides = new Map<Id<'table'>, ReturnType<typeof hiddenBy> | null>();
  readonly #withheld = new WeakMap<StoredRecord, readonly Id<'field'>[]>();

  constructor(stage: Pick<Reading, 'context' | 'nowMs' | 'schema'>, gate: Gate) {
    this.#gate = gate;
    this.#stage = stage;
    this.#schema = stage.schema;
    this.#context = { ...stage.context, userId: gate.userId, usersInMyGroups: gate.usersInMyGroups, nowMs: stage.nowMs, guards: true };
  }
  access(tableId: Id<'table'>): TableAccess { return this.#gate.table(tableId); }
  may(tableId: Id<'table'>, permission: Permission): boolean { return this.access(tableId).permissions.has(permission); }
  field(tableId: Id<'table'>, fieldId: Id<'field'>): FieldAccess { return this.access(tableId).fields.get(fieldId) ?? 'hidden'; }

  /** As a row of its own table, through the door of this request. */
  row(record: StoredRecord): boolean {
    let matcher = this.#rows.get(record.tableId);
    if (!matcher) {
      const { recordFilters, doorFilter } = this.access(record.tableId);
      const rules = this.#anyOf(recordFilters);
      const door = doorFilter ? compileFilter(doorFilter, this.#context) : () => true;
      const mayRead = this.may(record.tableId, 'record.read');
      this.#rows.set(record.tableId, matcher = (one) => mayRead && rules(one) && door(one));
    }
    return matcher(record);
  }
  /** Whether whoever adds this record may leave it like that: they see it afterwards, or a token adds for them and they would. */
  keeps(record: StoredRecord): boolean {
    const { addsOnly } = this.access(record.tableId);
    return addsOnly ? this.#anyOf(addsOnly.recordFilters)(record) : this.row(record);
  }
  /** As a link in a cell of another record. */
  link(record: StoredRecord): boolean {
    let matcher = this.#links.get(record.tableId);
    if (!matcher) {
      const sight = this.#gate.asLinks(record.tableId);
      this.#links.set(record.tableId, matcher = sight ? this.#anyOf(sight.recordFilters) : () => false);
    }
    return matcher(record);
  }
  /** Whether this link field may be given this record. What it has already may stay, so ask only about new ones. */
  offered(field: LinkField, record: StoredRecord): boolean {
    let matcher = this.#offers.get(field.id);
    if (!matcher) {
      const choices = this.access(field.tableId).linkChoices?.get(field.id);
      const fits: Matcher = choices === undefined ? () => true : choices === null ? () => false : compileFilter(choices, this.#context);
      // A stranger takes no link away from another record, and isn't told that somebody else has it.
      const isFree: Matcher = this.#gate.actor.kind === 'viewLink' ? freeIn(this.#schema, field) : () => true;
      this.#offers.set(field.id, matcher = (one) => isFree(one) && fits(one));
    }
    return record.tableId === field.options.tableId && this.link(record) && matcher(record) && !this.closes(field, record);
  }
  /**
   * Whether a condition keeps this record out of reach of a stranger through the link field: its own side of the link is withheld, and would be written from here,
   * or its name is, and choosing would tell it.
   */
  closes(field: LinkField, record: StoredRecord): boolean {
    const withheld = this.withheld(record);
    if (withheld.length === 0) return false;
    const { reverseFieldId } = field.options;
    const naming = this.#schema.tables.get(record.tableId)?.primaryFieldId;
    return (reverseFieldId !== null && withheld.includes(reverseFieldId)) || (!!naming && withheld.includes(naming));
  }
  /** Fields that a condition of the page hides for this record. undefined: there is none that has to be worked out here. */
  hides(record: StoredRecord): Id<'field'>[] | undefined {
    let of = this.#hides.get(record.tableId);
    if (of === undefined) { const { doorShowing } = this.access(record.tableId); this.#hides.set(record.tableId, of = doorShowing ? hiddenBy(this.#stage, doorShowing) : null); }
    return of?.(record);
  }
  /** For a stranger, what a condition hides is no matter of looks: the value is closed to them, wherever it would be read (decision 036). */
  withheld(record: StoredRecord): readonly Id<'field'>[] {
    if (this.#gate.door.via !== 'page' || !this.access(record.tableId).withholds) return [];
    let ids = this.#withheld.get(record);
    if (!ids) this.#withheld.set(record, ids = this.hides(record) ?? []);
    return ids;
  }
  linkNames(tableId: Id<'table'>): boolean { return this.#gate.asLinks(tableId)?.nameReadable ?? false; }

  #anyOf(filters: readonly FilterGroup[] | null): Matcher {
    if (filters === null) return () => true;
    const matchers = filters.map((filter) => compileFilter(filter, this.#context));
    return (record) => matchers.some((matches) => matches(record));
  }
}
