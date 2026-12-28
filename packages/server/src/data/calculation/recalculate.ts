import type { Field, Id } from '@sharetable/shared';
import { shownField } from '../cells/context.ts';
import type { Recalculate, Stage } from '../memory/stage.ts';
import { calculatorOf } from './calculators.ts';
import { planOf } from './plan.ts';
import type { Plan } from './plan.ts';

type RecordIds = Iterable<Id<'record'>>;

/** After every change of records: works out exactly the computed cells that can differ now, each at most once. */
export const recalculate: Recalculate = (stage) => {
  const plan = planOf(stage.schema);
  const work = new Work(stage, plan);
  for (const { id, tableId, kind, fieldIds } of stage.changes()) {
    // Records that linked to a deleted one are among the changes themselves.
    if (kind === 'deleted') continue;
    if (kind !== 'updated') for (const field of stage.schema.tables.get(tableId)?.fields ?? []) work.add(field.id, [id]);
    else if (stage.editedFields(id).size > 0) for (const fieldId of plan.onEdit.get(tableId) ?? []) work.add(fieldId, [id]);
    for (const fieldId of fieldIds) work.changed(fieldId, [id]);
  }
  work.run();
};

/** Works out these fields for all records and then everything that needs them. `ids`: only for these records; then all fields belong to their table. */
export function recalculateFields(stage: Stage, fieldIds: Iterable<Id<'field'>>, ids?: readonly Id<'record'>[]): void {
  const work = new Work(stage, planOf(stage.schema));
  for (const fieldId of fieldIds) {
    const field = stage.schema.fields.get(fieldId);
    if (!field) continue;
    work.add(fieldId, ids ?? [...stage.records(field.tableId)].map((record) => record.id));
  }
  work.run();
}

/** Works out these fields of one table for these records and nothing else. They must come in the order of the plan. */
export function recalculateOnly(stage: Stage, fieldIds: readonly Id<'field'>[], ids: readonly Id<'record'>[]): void {
  const plan = planOf(stage.schema);
  for (const fieldId of fieldIds) {
    const field = stage.schema.fields.get(fieldId);
    const calculate = field && calculatorOf(stage, plan, field);
    if (!calculate) continue;
    for (const id of ids) {
      const record = stage.record(field.tableId, id);
      if (record) stage.setComputed(field.tableId, id, fieldId, calculate(record));
    }
  }
}

/** These show names from elsewhere. The cell keeps its IDs when a name changes, and still whoever reads it must be worked out again. */
const SHOWS_NAMES: ReadonlySet<Field['type']> = new Set(['link', 'singleSelect', 'multiSelect', 'singleUser', 'multiUser', 'createdBy', 'modifiedBy', 'attachment']);

class Work {
  readonly #stage: Stage;
  readonly #plan: Plan;
  readonly #open = new Map<Id<'field'>, Set<Id<'record'>>>();
  constructor(stage: Stage, plan: Plan) { this.#stage = stage; this.#plan = plan; }

  add(fieldId: Id<'field'>, records: RecordIds): void {
    let open = this.#open.get(fieldId);
    if (!open) this.#open.set(fieldId, open = new Set());
    for (const id of records) open.add(id);
  }
  /** The value of this field is another one now: whoever needs it is next. */
  changed(fieldId: Id<'field'>, records: Id<'record'>[]): void {
    if (records.length === 0) return;
    for (const { fieldId: user, through } of this.#plan.graph.neededBy.get(fieldId) ?? []) {
      const field = this.#stage.schema.fields.get(user);
      const link = through === null ? undefined : this.#stage.schema.fields.get(through);
      // A link only passes a new name on. Without anyone who reads it there is nothing to do, and finding the records costs time.
      if (!field || (field.type === 'link' && !this.#plan.graph.neededBy.has(user))) continue;
      if (through === null) this.add(user, records);
      else if (link?.type === 'link') this.add(user, this.#stage.linking(link, records));
    }
  }
  /** In the order of the plan, so everything a field needs is ready before it. */
  run(): void {
    for (const fieldId of this.#plan.order) {
      const open = this.#open.get(fieldId);
      const field = this.#stage.schema.fields.get(fieldId);
      if (!open || !field) continue;
      const calculate = calculatorOf(this.#stage, this.#plan, field);
      const shown = shownField(field, this.#stage.context);
      const passesNames = shown !== undefined && SHOWS_NAMES.has(shown.type);
      const different: Id<'record'>[] = [];
      for (const id of open) {
        const record = this.#stage.record(field.tableId, id);
        if (!record) continue;
        const changed = calculate !== null && this.#stage.setComputed(field.tableId, id, fieldId, calculate(record));
        if (changed || passesNames) different.push(id);
      }
      this.changed(fieldId, different);
    }
  }
}
