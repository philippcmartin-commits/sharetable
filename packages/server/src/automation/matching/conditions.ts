import { fieldsInFilter } from '@sharetable/shared';
import type { Field, FilterGroup, Id, StoredRecord, Trigger } from '@sharetable/shared';
import { viewFilter } from '../../data/automations/viewFilter.ts';
import { zonesIn } from '../../data/calculation/plan.ts';
import { compileFilter } from '../../data/filter/compile.ts';
import type { FilterContext, Matcher as Fits } from '../../data/filter/compile.ts';
import type { BaseSchema } from '../../data/memory/schema.ts';
import type { Reading } from '../../data/memory/stage.ts';
import { dayOf } from '../../time/zones.ts';
import type { Moment } from './moments.ts';

/** The filter reads cells through `see` only, so this is never looked at. */
const UNUSED = {} as StoredRecord;

/** Decides whether records fit. For one transaction: filters are prepared once, and views and fields stay as they are that long. */
export class Conditions {
  readonly #stage: Reading;
  readonly #context: Omit<FilterContext, 'nowMs'>;
  readonly #prepared = new Map<FilterGroup, { fits: Fits; /** null: at any time. */ atMs: number | null }>();
  readonly #views = new Map<Id<'view'>, FilterGroup | null>();
  #moment: Moment | null = null;

  constructor(stage: Reading) {
    this.#stage = stage;
    this.#context = {
      ...stage.context, userId: null, usersInMyGroups: new Set(),
      linkName: (id) => this.#moment?.linkName(id) ?? '', see: (_, field) => this.#moment?.cell(field) ?? null,
    };
  }

  fits(filter: FilterGroup, moment: Moment): boolean {
    let known = this.#prepared.get(filter);
    if (!known || (known.atMs !== null && known.atMs !== moment.atMs)) {
      known = { fits: compileFilter(filter, { ...this.#context, nowMs: moment.atMs }), atMs: zonesIn(filter).length > 0 ? moment.atMs : null };
      this.#prepared.set(filter, known);
    }
    this.#moment = moment;
    return known.fits(UNUSED);
  }
  /** null: nothing may start with this view. */
  ofView(tableId: Id<'table'>, viewId: Id<'view'>): FilterGroup | null {
    let filter = this.#views.get(viewId);
    if (filter === undefined) this.#views.set(viewId, filter = viewFilter(this.#stage.db, tableId, viewId));
    return filter;
  }
  /** What records have to begin to fit. null: nothing can begin, because the view can't be used. undefined: this trigger doesn't ask that. */
  toBegin(trigger: Trigger): FilterGroup | null | undefined {
    if (trigger.type === 'recordMatches') return trigger.filter;
    return trigger.type === 'recordEntersView' ? this.ofView(trigger.tableId, trigger.viewId) : undefined;
  }
}

/** Whether a midnight that this filter depends on lies between the two times. */
export const isNewDay = (filter: FilterGroup, sinceMs: number, nowMs: number): boolean => zonesIn(filter).some((zone) => dayOf(sinceMs, zone) !== dayOf(nowMs, zone));
export const dependsOnTime = (filter: FilterGroup): boolean => zonesIn(filter).length > 0;

/** What the answer of a filter rests on besides the records. While `text` stays the same and no table was converted, so does who fits. */
export function basisOf(schema: BaseSchema, tableId: Id<'table'>, filter: FilterGroup | null): { text: string; tables: ReadonlySet<Id<'table'>> } {
  const fields = new Map<Id<'field'>, Field>();
  const add = (id: Id<'field'> | null | undefined): void => {
    const field = id ? schema.fields.get(id) : undefined;
    if (!field || fields.has(field.id)) return;
    fields.set(field.id, field);
    if (field.type === 'lookup') { add(field.options.linkFieldId); add(field.options.targetFieldId); }
    // A link shows the names of the other table.
    if (field.type === 'link') add(schema.tables.get(field.options.tableId)?.primaryFieldId);
  };
  if (filter) fieldsInFilter(filter).forEach(add);
  const settings = [...fields.values()].map(({ id, type, options }) => [id, type, options]);
  return { text: JSON.stringify([filter, schema.timeZone, schema.tables.has(tableId), settings]), tables: new Set([tableId, ...[...fields.values()].map((field) => field.tableId)]) };
}
