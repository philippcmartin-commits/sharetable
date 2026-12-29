import { AppError, READ_ONLY_TYPES, fieldsInFilter } from '@toastable/shared';
import type { AnswerCells, Field, FilterGroup, FormConfig, FormField, Id, StoredCell } from '@toastable/shared';
import { validateCell } from '../cells/validate.ts';
import { defaultCell } from '../records/defaults.ts';
import type { Gate } from '../gate.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { filterProblem } from '../structure/settle.ts';
import { isTakenAway, limitsOf } from '../syncs/limits.ts';
import { besideFor } from './beside.ts';
import { freeIn } from '../records/sight.ts';
import { isOffered, offerOf } from './choices.ts';
import type { Offer } from './choices.ts';
import { reduced } from './conditions.ts';
import { asCopied, stillFits } from './copy.ts';
import type { FormCopy } from './copy.ts';

/** Who fills it in. `gate`: as a person of the base or the page sees it. `mayFilterBy`: whether a filter may use this field in front of them. */
export type Way = { by: 'link'; copy: FormCopy } | { by: 'person'; gate: Gate; onPage: boolean; mayFilterBy(id: Id<'field'>): boolean; /** Somebody published it, as a page. */ isDecided: boolean };
export interface Question {
  config: FormField; field: Field; /** Names only other questions of the plan. */ showIf: FilterGroup | null;
  /** What it begins with: what the form suggests, or else the default value of the field. undefined: nothing. */ suggested: unknown;
  /** Link fields only. */ offer: Offer | null;
}
/** The form as it works at this moment for whoever fills it in. Both what they see and what they may send come from here. */
export interface Plan {
  tableId: Id<'table'>; form: FormConfig; questions: Question[];
  /** What the server writes without asking. */ fixed: AnswerCells;
  /** A question that must be answered can't be asked any more, so nobody can send the form. */ lacks: boolean;
}

export function planOf(stage: Reading, { tableId, form }: Pick<FormCopy, 'tableId' | 'form'>, way: Way): Plan {
  // The copy of a table of another base can be closed for new records.
  const plan: Plan = { tableId, form, questions: [], fixed: {}, lacks: limitsOf(stage.db, tableId)?.mayCreate === false };
  const known = new Map<Id<'field'>, { cell: StoredCell } | 'asked'>();
  const facts = {
    known: (id: Id<'field'>) => known.get(id) ?? 'gone' as const,
    mayChoose: (fieldId: Id<'field'>, id: string) => { const offer = plan.questions.find((one) => one.field.id === fieldId)?.offer; return !!offer && isOffered(stage, offer, id); },
  };
  for (const config of form.fields) {
    const id = config.fieldId;
    const showIf = config.showIf ? reduced(stage, config.showIf, facts) : true;
    const field = writable(stage, tableId, id, way);
    // Never asked, so it is empty for the conditions after it. And in the record too: the form says that it doesn't apply, so the default value of the field doesn't either.
    if (showIf === false) { known.set(id, { cell: null }); if (field) plan.fixed[id] = null; continue; }
    const question = field && config.asked ? questionOf(stage, config, field, way) : null;
    const cell = field && !config.asked ? fixedCell(stage, field, config.defaultValue) : undefined;
    if (question) { plan.questions.push({ ...question, showIf: showIf === true ? null : showIf }); known.set(id, 'asked'); }
    else if (cell !== undefined) { plan.fixed[id] = cell; known.set(id, { cell }); }
    // Nothing is ever true of a field that is gone. A condition never becomes wider.
    else if (config.required) plan.lacks = true;
  }
  return plan;
}

function writable(stage: Reading, tableId: Id<'table'>, id: Id<'field'>, way: Way): Field | null {
  const field = stage.schema.fields.get(id);
  if (field?.tableId !== tableId || READ_ONLY_TYPES.has(field.type) || isTakenAway(limitsOf(stage.db, tableId), field)) return null;
  return way.by === 'link' && !stillFits(way.copy.fields.find((one) => one.id === id), field) ? null : field;
}

function questionOf(stage: Reading, config: FormField, now: Field, way: Way): Omit<Question, 'showIf'> | null {
  if (way.by === 'person' && way.gate.table(now.tableId).fields.get(now.id) !== 'editable') return null;
  // Names of people are never for strangers.
  if (way.by === 'link' && (now.type === 'singleUser' || now.type === 'multiUser')) return null;
  const copied = way.by === 'link' ? way.copy.fields.find((one) => one.id === now.id) : undefined;
  const field = copied ? asCopied(copied, now) : now;
  if ((field.type === 'singleSelect' || field.type === 'multiSelect') && field.options.options.length === 0) return null;
  if (field.type !== 'link') {
    const stored = way.by === 'link' ? copied?.default : stage.schema.defaults.get(field.id);
    const suggested = config.defaultValue ?? defaultCell(stage, field, stored, way.by === 'person' ? way.gate.userId : null) ?? undefined;
    return { config, field, suggested, offer: null };
  }
  const filter = config.linkChoices;
  // Without a filter a page and a link offer nothing: nobody said which records may be known there.
  if (filter ? !isUsable(stage, field.options.tableId, filter, way) : way.by === 'link' || way.onPage) return null;
  return { config, field, suggested: config.defaultValue, offer: { ...offerOf(stage, field, filter, way.by === 'person' ? way.gate : null), beside: besideFor(stage, field, config.linkShows, way) } };
}
function isUsable({ schema }: Reading, tableId: Id<'table'>, filter: FilterGroup, way: Way): boolean {
  const may = way.by === 'person' ? way.mayFilterBy : (id: Id<'field'>) => stillFits(way.copy.fields.find((one) => one.id === id), schema.fields.get(id));
  return [...fieldsInFilter(filter)].every(may) && filterProblem(filter, tableId, (id) => schema.fields.get(id)) === null;
}

/** What the builder chose, as far as it still exists. undefined: it can't be written any more. */
function fixedCell(stage: Reading, field: Field, value: unknown): StoredCell | undefined {
  // Files belong to one record.
  if (field.type === 'attachment') return undefined;
  const cell = checkedCell(field, value);
  if (cell === undefined || cell === null) return cell;
  const exists = field.type === 'link' ? linkable(stage, field) : field.type === 'singleUser' || field.type === 'multiUser' ? (id: string) => isPerson(stage, id) : null;
  if (!exists) return cell;
  const left = [cell].flat().filter((id) => exists(String(id)));
  if (left.length === 0) return undefined;
  return field.type === 'singleUser' ? cell : left as StoredCell;
}
function linkable(stage: Reading, field: Extract<Field, { type: 'link' }>): (id: string) => boolean {
  const isFree = freeIn(stage.schema, field);
  return (id) => { const record = stage.record(field.options.tableId, id as Id<'record'>); return record !== undefined && isFree(record); };
}
const isPerson = ({ db }: Reading, id: string): boolean => prepared(db, "SELECT 1 FROM users WHERE id = ? AND status <> 'removed'").get(id) !== undefined;

/** undefined: the value doesn't fit the field. */
export function checkedCell(field: Field, value: unknown): StoredCell | undefined {
  try { return validateCell(field, value); } catch (error) {
    if (error instanceof AppError) return undefined;
    throw error;
  }
}
