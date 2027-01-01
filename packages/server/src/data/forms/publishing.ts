import { AppError, fieldsInFilter, phrase, READ_ONLY_TYPES } from '@toastable/shared';
import type { FormConfig, FormField, Id, Said } from '@toastable/shared';
import type { Gate } from '../gate.ts';
import type { Reading } from '../memory/stage.ts';
import { checkedCell } from '../records/defaults.ts';
import { refuseReadOnly } from '../records/request.ts';
import { Sight } from '../records/sight.ts';
import { isReadable, isReadableInFull, seesAllRecords } from '../structure/reach.ts';
import { copyOf } from './copy.ts';
import type { FormCopy } from './copy.ts';
import type { FormPlace } from './find.ts';
import { planOf } from './plan.ts';

const UNSEEN_VALUE = phrase('The form fills in a person or a record that you cannot see');
const refuse = (message: Said): never => { throw new AppError('notAllowed', message); };

/**
 * A link gives strangers what the form gives. So whoever publishes it needs all of that in the base themselves: creating records without a
 * limit, writing every field of the form, and reading every record that it offers. Returns the copy that the link will show.
 */
export function copyToPublish(stage: Reading, gate: Gate, place: FormPlace): FormCopy {
  refuseReadOnly(gate);
  if (place.ownerId !== null) throw new AppError('conflict', 'Only a shared view can be published. This one is personal');
  const { permissions, recordFilters } = gate.table(place.tableId);
  if (!permissions.has('form.publishLink')) refuse(phrase('You do not have the permission for this'));
  if (!permissions.has('record.read') || !permissions.has('record.create') || recordFilters !== null) refuse(phrase('Publishing needs the right to add records to this table and to see all of them'));
  const lacking = lackingForForm(stage, gate, place);
  if (lacking) refuse(lacking);
  const copy = copyOf(place, stage.schema);
  const plan = planOf(stage, copy, { by: 'link', copy });
  if (plan.lacks) throw new AppError('conflict', 'A question that must be answered cannot be asked by link. Fields for people, computed fields and links without a filter for the choices are left out there');
  if (plan.questions.length === 0) throw new AppError('conflict', 'This form asks nothing by link');
  return copy;
}

/** What the questions and the filled in values of a form give, and this person doesn't have. null: nothing. For links and for pages of an interface. */
export function lackingForForm(stage: Reading, gate: Gate, { tableId, form }: { tableId: Id<'table'>; form: Pick<FormConfig, 'fields'> }): string | null {
  if (!form.fields.every(({ fieldId }) => canWrite(stage, gate, tableId, fieldId))) return phrase('The form has a field that you cannot change, so you cannot publish it');
  const seesOffers = form.fields.every((config) => {
    const field = stage.schema.fields.get(config.fieldId);
    return field?.type !== 'link' || !config.asked || !config.linkChoices
      || seesWholeTable(stage, gate, field.options.tableId, [...fieldsInFilter(config.linkChoices), ...(config.linkShows ? [config.linkShows] : [])]);
  });
  if (!seesOffers) return phrase('The form offers records of a table that you cannot see completely, so you cannot publish it');
  return seesFixedValues(stage, gate, filledIn(form.fields)) ? null : UNSEEN_VALUE;
}

/** A field that is gone or that only the server fills gives nothing, so it needs nothing. */
function canWrite({ schema }: Reading, gate: Gate, tableId: Id<'table'>, id: Id<'field'>): boolean {
  const field = schema.fields.get(id);
  if (!field || field.tableId !== tableId) return true;
  return READ_ONLY_TYPES.has(field.type) ? isReadable(gate, schema, id) : gate.table(tableId).fields.get(id) === 'editable';
}
/** Whoever fills it in gets names from this table, chosen by these fields, and perhaps one of them beside the name. */
function seesWholeTable({ schema }: Reading, gate: Gate, tableId: Id<'table'>, otherFields: readonly Id<'field'>[]): boolean {
  const naming = schema.tables.get(tableId)?.primaryFieldId;
  // The filter works on whole values for whoever fills it in. A lookup is cut for the builder, so its conditions could tell them what they don't see.
  return seesAllRecords(gate, tableId) && [...otherFields, ...(naming ? [naming] : [])].every((id) => !schema.fields.has(id) || isReadableInFull(gate, schema, id));
}
/** People and records that every answer will name. For whoever saves the form, too: they can't write into a record that they don't see. */
export function needFixedValues(stage: Reading, gate: Gate, fields: readonly FormField[]): void {
  if (!seesFixedValues(stage, gate, filledIn(fields))) refuse(UNSEEN_VALUE);
}
interface FixedValue { fieldId: Id<'field'>; value: unknown }
const filledIn = (fields: readonly FormField[]): FixedValue[] => fields.flatMap(({ asked, fieldId, defaultValue }) => (asked ? [] : [{ fieldId, value: defaultValue }]));
/** Whether this person may know everybody and every record in it, because others will meet them through the page. */
export function seesFixedValues(stage: Reading, gate: Gate, values: readonly FixedValue[]): boolean {
  const sight = new Sight(stage, gate);
  return values.every(({ fieldId, value }) => {
    const field = stage.schema.fields.get(fieldId);
    if (field?.type !== 'singleUser' && field?.type !== 'multiUser' && field?.type !== 'link') return true;
    const ids = [checkedCell(field, value) ?? []].flat().map(String);
    const isKnown = field.type === 'link'
      ? (id: string) => { const record = stage.record(field.options.tableId, id as Id<'record'>); return !record || sight.link(record); }
      : (id: string) => !stage.context.user(id as Id<'user'>) || gate.mayName(id as Id<'user'>, stage.schema.id);
    return ids.every(isKnown);
  });
}
