import type { FieldAccess, FilterGroup, Id, Permission, StoredRecord, TableAccess } from '@sharetable/shared';
import { compileFilter } from '../filter/compile.ts';
import type { FilterContext, Matcher } from '../filter/compile.ts';
import type { Gate } from '../gate.ts';
import type { LinkField } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';

/**
 * What the acting person sees, judged by the records as they are now, inside a transaction with its changes.
 * The filters of access rules read full values, not the reduced ones the person gets to see.
 */
export class Sight {
  readonly #gate: Gate;
  readonly #context: FilterContext;
  readonly #rows = new Map<Id<'table'>, Matcher>();
  readonly #links = new Map<Id<'table'>, Matcher>();
  readonly #offers = new Map<Id<'field'>, Matcher>();

  constructor(stage: Pick<Reading, 'context' | 'nowMs'>, gate: Gate) {
    this.#gate = gate;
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
      this.#offers.set(field.id, matcher = choices === undefined ? () => true : choices === null ? () => false : compileFilter(choices, this.#context));
    }
    return record.tableId === field.options.tableId && this.link(record) && matcher(record);
  }
  linkNames(tableId: Id<'table'>): boolean { return this.#gate.asLinks(tableId)?.nameReadable ?? false; }

  #anyOf(filters: readonly FilterGroup[] | null): Matcher {
    if (filters === null) return () => true;
    const matchers = filters.map((filter) => compileFilter(filter, this.#context));
    return (record) => matchers.some((matches) => matches(record));
  }
}
