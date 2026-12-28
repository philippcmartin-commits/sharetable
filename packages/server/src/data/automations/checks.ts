import { asksForUser, expressionSchema, fieldsInFilter, isId, leavesOf, phrase, READ_ONLY_TYPES, readDraft, stepSchema, triggerSchema } from '@sharetable/shared';
import type { AutomationDefinition, AutomationDraft, AutomationProblem, DraftStep, Expression, Field, FieldWrite, FilterGroup, Id, Said, Step, Trigger } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Unsaid } from '../../language/said.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import { filterProblem } from '../structure/settle.ts';
import { VIEW, viewFrom } from '../structure/storedViews.ts';
import { storedMailServer } from '../mail/server.ts';
import { goneFrom } from '../notifications/people.ts';
import { misfit, noRecordOf } from './fits.ts';
import { isBlank, receiverProblem } from './mailSteps.ts';
import type { Reach } from './reach.ts';
import { scriptProblems } from './scripts.ts';
import type { SecretSight } from './secretUses.ts';
import { UNKNOWN, itemOf, kindOf, outputShape, shapeOf, triggerShape } from './shapes.ts';
import type { Known, Shape } from './shapes.ts';

/** Where it is checked. `reach`: what the asking person may use, or everything for an automation that runs. */
interface Checking { db: Database; schema: BaseSchema; reach: Reach; secrets: SecretSight }
type Path = AutomationProblem['path'];
type SimpleStep = Exclude<Step, { type: 'conditional' | 'repeat' }>;
/** The same for a hidden thing and one that is gone, so nobody learns which. */
const GONE = {
  table: phrase('This table does not exist any more, or you have no access to it'), field: phrase('This field does not exist any more, or you have no access to it'),
  view: phrase('This view does not exist any more, or you have no access to it'), form: phrase('This form does not exist any more, or you have no access to it'),
};
const CANNOT = {
  'record.create': phrase('You cannot create records of this table'), 'record.update': phrase('You cannot change records of this table'), 'record.delete': phrase('You cannot delete records of this table'),
};

/** Everything that has to be put right before this can be published or tested. Nothing: it can. */
export function problemsOf(draft: AutomationDraft, checking: Checking): Unsaid<AutomationProblem>[] {
  const read = readDraft(draft);
  const check = new Check(checking);
  check.all(draft);
  // One missing setting can break several rules.
  const seen = new Set<string>();
  return [...('problems' in read ? read.problems : []), ...check.problems].filter(({ stepId, path, message }) => {
    const key = JSON.stringify([stepId, path, message]);
    return !seen.has(key) && seen.add(key);
  });
}
/** Only for a draft without problems. What was left out has its usual value then. */
export function definitionOf(draft: AutomationDraft): AutomationDefinition {
  const read = readDraft(draft);
  if ('definition' in read) return read.definition;
  throw new Error('This draft still has gaps');
}
/** The same for the parts that are complete, to test one of them while others are not. */
export function filledIn({ trigger, steps }: AutomationDraft): AutomationDraft {
  const fill = (level: readonly DraftStep[]): DraftStep[] => level.map((step) => (step.type === 'repeat' ? { ...step, steps: fill(step.steps) }
    : step.type === 'conditional' ? { ...step, branches: step.branches.map((branch) => ({ ...branch, steps: fill(branch.steps) })) } : (stepSchema.safeParse(step).data ?? step) as DraftStep));
  return { trigger: triggerSchema.safeParse(trigger).data ?? trigger, steps: fill(steps) };
}

/** Goes through the draft and looks at every part that is complete, so half a draft gets as many hints as possible. */
class Check {
  readonly problems: Unsaid<AutomationProblem>[] = [];
  readonly #checking: Checking;
  #stepId: Id<'step'> | null = null;
  constructor(checking: Checking) { this.#checking = checking; }

  all({ trigger, steps }: AutomationDraft): void {
    const whole = triggerSchema.safeParse(trigger).data;
    if (whole) this.#trigger(whole);
    const tableId = 'tableId' in trigger && isId('table', trigger.tableId) ? trigger.tableId : null;
    this.#steps(steps, { values: new Map([['trigger', triggerShape(trigger.type, tableId)]]), items: new Map() });
  }
  #say(message: Said, ...path: Path): void { this.problems.push({ stepId: this.#stepId, path, message }); }

  #trigger(trigger: Trigger): void {
    if (trigger.type === 'schedule') return;
    const { tableId } = trigger;
    if (!this.#table(tableId)) return;
    switch (trigger.type) {
      case 'recordUpdated':
        if (trigger.viewId !== null) this.#view(tableId, trigger.viewId, 'viewId');
        if (trigger.fieldIds !== 'all') for (const [index, id] of trigger.fieldIds.entries()) this.#field(tableId, id, 'fieldIds', index);
        break;
      case 'recordMatches': this.#filter(tableId, trigger.filter, 'filter'); break;
      case 'recordEntersView': this.#view(tableId, trigger.viewId, 'viewId'); break;
      case 'cellChanged':
        this.#field(tableId, trigger.fieldId, 'fieldId');
        for (const side of ['from', 'to'] as const) { const filter = trigger[side]; if (filter) this.#filter(tableId, filter, side); }
        break;
      case 'formSubmitted': this.#form(tableId, trigger.formId); break;
      default:
    }
  }

  #steps(level: readonly DraftStep[], before: Known): void {
    const values = new Map(before.values);
    const known: Known = { values, items: before.items };
    for (const step of level) {
      this.#stepId = step.id;
      let output: Shape = UNKNOWN;
      if (step.type === 'conditional') {
        for (const [index, { when }] of step.branches.entries()) for (const one of expressionsInside(when)) this.#expression(one, known, 'branches', index, 'when');
        for (const { steps } of step.branches) this.#steps(steps, known);
      } else if (step.type === 'repeat') {
        const items = expressionSchema.safeParse(step.items).data;
        const shape = items ? this.#expression(items, known, 'items') : UNKNOWN;
        this.#steps(step.steps, { values, items: new Map([...known.items, [step.id, itemOf(shape)]]) });
      } else {
        const whole = stepSchema.safeParse(step).data;
        if (whole) { this.#simple(whole as SimpleStep, known); output = outputShape(whole, this.#checking.reach, known); }
      }
      values.set(step.id, output);
    }
  }
  #simple(step: SimpleStep, known: Known): void {
    const { reach } = this.#checking;
    switch (step.type) {
      case 'createRecord':
        if (!this.#table(step.tableId, 'record.create')) return;
        this.#writes(step.tableId, step.fields, known);
        for (const [index, id] of step.uniqueBy.entries()) if (reach.field(id)?.type === 'attachment') this.#say(phrase('Files cannot be part of the key'), 'uniqueBy', index);
        // A record that has the key already is changed instead.
        if (step.uniqueBy.length > 0 && step.whenExists !== 'keep' && !reach.may(step.tableId, 'record.update')) this.#say(phrase('You cannot change records of this table'), 'whenExists');
        return;
      case 'updateRecord':
        if (this.#table(step.tableId, 'record.update')) { this.#record(step.tableId, step.recordId, known); this.#writes(step.tableId, step.fields, known); }
        return;
      case 'deleteRecord': if (this.#table(step.tableId, 'record.delete')) this.#record(step.tableId, step.recordId, known); return;
      case 'findRecords': {
        if (!this.#table(step.tableId)) return;
        if (step.by.kind === 'view') { this.#view(step.tableId, step.by.viewId, 'by', 'viewId'); return; }
        this.#filter(step.tableId, step.by.filter as FilterGroup, 'by', 'filter');
        for (const { value } of leavesOf(step.by.filter)) if (typeof value === 'object' && value !== null && 'expr' in value) this.#expression(value.expr, known, 'by', 'filter');
        return;
      }
      case 'sortList':
        this.#expression(step.list, known, 'list');
        for (const [index, { path }] of step.by.entries()) if (path.some((key) => isId('field', key) && !reach.field(key))) this.#say(GONE.field, 'by', index);
        return;
      case 'runScript':
        for (const [name, input] of Object.entries(step.inputs)) this.#expression(input, known, 'inputs', name);
        for (const { path, message } of scriptProblems(step, (name) => this.#checking.secrets(step.id, name))) this.#say(message, ...path);
        return;
      case 'sendEmail':
        if (!storedMailServer(this.#checking.db)) this.#say(phrase('No mail server is entered. Somebody who manages the settings can enter one under “Users and settings”, “Email”'));
        for (const name of ['to', 'cc', 'replyTo'] as const) {
          const receivers = step[name];
          if (receivers === null) continue;
          const problem = receiverProblem(receivers, this.#expression(receivers, known, name), reach);
          if (problem) this.#say(problem, name);
        }
        if (isBlank(step.to)) this.#say(phrase('Choose who gets the email'), 'to');
        for (const name of ['subject', 'text'] as const) { this.#expression(step[name], known, name); if (isBlank(step[name])) this.#say(phrase('Write something here'), name); }
        return;
      case 'notify': {
        const { db } = this.#checking;
        if (step.userIds.some((id) => !reach.person(id)) || goneFrom(db, step).length > 0) this.#say(phrase('Somebody chosen here is gone, or you cannot choose them'), 'people');
        if (step.people) { const kind = kindOf(this.#expression(step.people, known, 'people'), reach)?.kind; if (kind && kind !== 'user' && kind !== 'other') this.#say(phrase('Choose a field for people'), 'people'); }
        if (step.recordId) this.#expression(step.recordId, known, 'recordId');
        this.#expression(step.text, known, 'text');
        if (isBlank(step.text)) this.#say(phrase('Write something here'), 'text');
      }
    }
  }

  #table(id: Id<'table'>, permission?: 'record.create' | 'record.update' | 'record.delete'): boolean {
    const { reach } = this.#checking;
    const isThere = reach.table(id) !== undefined;
    if (!isThere) this.#say(GONE.table, 'tableId');
    else if (permission && !reach.may(id, permission)) this.#say(CANNOT[permission], 'tableId');
    return isThere;
  }
  #field(tableId: Id<'table'>, id: Id<'field'>, ...path: Path): Field | null {
    const field = this.#checking.reach.field(id);
    if (field?.tableId === tableId) return field;
    this.#say(field ? phrase('This field is in another table') : GONE.field, ...path);
    return null;
  }
  #filter(tableId: Id<'table'>, filter: FilterGroup, ...path: Path): void {
    const { reach } = this.#checking;
    const problem = [...fieldsInFilter(filter)].some((id) => !reach.field(id)) ? phrase('A condition uses a field that does not exist any more, or that you have no access to') : filterProblem(filter, tableId, reach.field);
    if (problem) { this.#say(problem, ...path); return; }
    for (const { fieldId, value } of leavesOf(filter)) {
      const field = reach.field(fieldId);
      const chosen = [value].flat().filter((one) => isId('option', one));
      if ((field?.type === 'singleSelect' || field?.type === 'multiSelect') && chosen.some((id) => !field.options.options.some((option) => option.id === id)))
        this.#say(phrase('A condition uses an option of “{name}” that does not exist any more', { name: field.name }), ...path);
    }
  }
  #view(tableId: Id<'table'>, id: Id<'view'>, ...path: Path): void {
    const { db, reach: { userId } } = this.#checking;
    const row = prepared(db, `${VIEW} WHERE id = ? AND table_id = ? AND deleted_at IS NULL`).get(id, tableId);
    const view = row && viewFrom(row);
    // Nobody learns of the personal view of somebody else.
    if (!view || (view.ownerId !== null && view.ownerId !== userId)) this.#say(GONE.view, ...path);
    else if (view.ownerId !== null) this.#say(phrase('This view belongs to you alone, so an automation cannot use it. Choose a shared one'), ...path);
    else if (view.config?.type === 'form') this.#say(phrase('A form shows no records. Choose another view'), ...path);
    else if (view.config?.filter && asksForUser(view.config.filter)) this.#say(phrase('This view asks who is looking at it, and an automation is nobody. Choose another one'), ...path);
  }
  #form(tableId: Id<'table'>, id: Id<'view'> | Id<'page'>): void {
    const { db, schema } = this.#checking;
    const row = isId('view', id) ? prepared(db, `${VIEW} WHERE id = ? AND table_id = ? AND type = 'form' AND owner_id IS NULL AND deleted_at IS NULL`).get(id, tableId)
      : prepared(db, 'SELECT p.id FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE p.id = ? AND i.base_id = ? AND p.deleted_at IS NULL AND i.deleted_at IS NULL').get(id, schema.id);
    if (!row) this.#say(GONE.form, 'formId');
  }

  #record(tableId: Id<'table'>, expression: Expression, known: Known): void {
    const count = this.problems.length;
    const shape = this.#expression(expression, known, 'recordId');
    const problem = this.problems.length === count ? noRecordOf(tableId, shape, this.#checking.reach) : null;
    if (problem) this.#say(problem, 'recordId');
  }
  #writes(tableId: Id<'table'>, writes: Readonly<Record<string, FieldWrite>>, known: Known): void {
    const { reach, schema } = this.#checking;
    for (const [id, write] of Object.entries(writes) as [Id<'field'>, FieldWrite][]) {
      const adds = 'add' in write;
      const count = this.problems.length;
      const field = this.#field(tableId, id, 'fields', id);
      const shape = this.#expression(adds ? write.add : write, known, 'fields', id);
      if (!field || this.problems.length > count) continue;
      const problem = READ_ONLY_TYPES.has(field.type) ? phrase('“{name}” is filled by itself and cannot be written', { name: field.name })
        : !reach.edits(field) ? phrase('You cannot edit “{name}”', { name: field.name })
          : adds && !['link', 'multiSelect', 'multiUser'].includes(field.type) ? phrase('Only a field for several values can be added to, and “{name}” takes one', { name: field.name })
            : misfit(field, shape, reach, schema.timeZone);
      if (problem) this.#say(problem, 'fields', id);
    }
  }
  /** Names each field that is gone, and says what the value looks like. */
  #expression(expression: Expression, known: Known, ...path: Path): Shape {
    const { reach } = this.#checking;
    if (namedFields(expression).some((id) => !reach.field(id))) this.#say(phrase('This uses a field that does not exist any more, or that you have no access to'), ...path);
    if (namedTables(expression).some((id) => !reach.table(id))) this.#say(GONE.table, ...path);
    // For a field nobody finds the shape is unknown, so only one of the two is said.
    if (partsOf(expression).some((part) => shapeOf(part, known, reach).is === 'nothing')) this.#say(phrase('This uses a field that the record does not have, because it is in another table'), ...path);
    return shapeOf(expression, known, reach);
  }
}

/** The complete expressions in conditions that nobody has checked yet. Whatever else is in there, `readDraft` says that it is missing. */
function expressionsInside(value: unknown): Expression[] {
  if (Array.isArray(value)) return value.flatMap(expressionsInside);
  if (typeof value !== 'object' || value === null) return [];
  const whole = expressionSchema.safeParse(value).data;
  return whole ? [whole] : Object.values(value).flatMap(expressionsInside);
}
const partsOf = (expression: Expression): Expression[] => [expression, ...(expression.k === 'text' ? expression.parts : expression.k === 'call' ? expression.args : []).flatMap(partsOf)];
/** Only the function that gives a name has a table in it. */
function namedTables(expression: Expression): Id<'table'>[] {
  const inside = expression.k === 'text' ? expression.parts : expression.k === 'call' ? expression.args : [];
  const own = expression.k === 'call' && expression.fn === 'nameOf' ? inside.flatMap((arg) => (arg.k === 'value' && isId('table', arg.value) ? [arg.value] : [])) : [];
  return [...own, ...inside.flatMap(namedTables)];
}
function namedFields(expression: Expression): Id<'field'>[] {
  switch (expression.k) {
    case 'ref': case 'item': return expression.path.filter((key) => isId('field', key));
    case 'text': return expression.parts.flatMap(namedFields);
    // A field can also be an argument, as in map(records, "cells", field).
    case 'call': return expression.args.flatMap((arg) => (arg.k === 'value' ? (isId('field', arg.value) ? [arg.value] : []) : namedFields(arg)));
    case 'value': return [];
  }
}
