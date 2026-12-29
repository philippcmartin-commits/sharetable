import { COMPUTED_TYPES, PARCEL_LIMITS, phrase } from '@toastable/shared';
import type { FieldType, Id, Said } from '@toastable/shared';
import type { Leftovers } from '../../../data/moving/parcel/left.ts';
import { asValue, quoted } from '../../../language/said.ts';
import type { Kind } from '../formulas/kinds.ts';
import { idFor } from '../ids.ts';
import { at, listAt, numberAt, textAt } from '../loose.ts';
import type { FieldThere, TableThere } from '../schema.ts';
import { choicesOf } from './choices.ts';
import { computedOf } from './computed.ts';
import { linkOf } from './links.ts';
import { currencyOf, dateFormatOf, durationOf, isTwelveHours, precisionOf, zoneNotes, zoneOf } from './looks.ts';
import type { PlannedField, Reads } from './planned.ts';

interface PlanAround {
  table: TableThere; tables: readonly TableThere[]; fieldKind(id: string): Kind | undefined; /** Of the new base. */ timeZone: string; left: Leftovers;
}
interface Made { type: FieldType; options?: object; reads: Reads; compare?: boolean; /** What people should know. */ notes?: Said[]; /** Why it is only a text now. */ lost?: Said }

/** One field of ours for one of theirs. null: there is nothing to it. */
function planField(there: FieldThere, around: PlanAround): PlannedField | null {
  const where = `${around.table.name} / ${there.name}`;
  const what = there.type === 'formula' || there.type === 'rollup' ? 'formula' : there.type === 'multipleRecordLinks' ? 'link' : 'field';
  const say = (how: 'changed' | 'missing', why: Said): void => {
    around.left.add({ where, what, how, why, original: textAt(there.options, 'formula') ?? { type: there.type, options: there.options } });
  };
  if (there.type === 'manualSort') { say('missing', phrase('The order that somebody made by hand can’t be read, so the records come in the order in which Airtable gives them')); return null; }
  const { type, options = {}, reads, compare = false, notes = [], lost } = madeOf(there, around);
  if (lost !== undefined) say('changed', phrase('It holds the last values as text. {why}', { why: asValue(lost) }));
  for (const note of notes) say('changed', note);
  return { there, reads, field: { id: idFor('field', there.id), name: there.name.slice(0, 2000), description: there.description.slice(0, 20_000), type, options, compare } };
}

const LONG_TEXT = { rich: false };
const asText = (lost: Said): Made => ({ type: 'longText', options: LONG_TEXT, reads: { how: 'asText' }, lost });
const plain = (type: FieldType, how: 'text' | 'number' | 'day' | 'time' | 'files', options: object = {}, notes: Said[] = []): Made => ({ type, options, reads: { how }, notes });

function madeOf(there: FieldThere, around: PlanAround): Made {
  const { options, type } = there;
  switch (type) {
    case 'singleLineText': return plain('text', 'text');
    case 'multilineText': return plain('longText', 'text', LONG_TEXT);
    case 'richText': return plain('longText', 'text', { rich: true });
    case 'email': return plain('email', 'text');
    case 'url': return plain('url', 'text');
    case 'phoneNumber': return plain('phone', 'text');
    case 'number': return plain('number', 'number', { precision: precisionOf(options), allowNegative: true });
    case 'percent': return plain('percent', 'number', { precision: precisionOf(options) });
    case 'currency': return plain('currency', 'number', currencyOf(options), (textAt(options, 'symbol')?.trim().length ?? 1) > 5 ? [phrase('The sign of the currency was too long and is cut')] : []);
    case 'duration': return plain('duration', 'number', { format: durationOf(options) }, /S{2,}$/.test(textAt(options, 'durationFormat') ?? '') ? [phrase('It is shown with tenths of a second. The values keep all digits')] : []);
    case 'rating': return ratingOf(options);
    case 'checkbox': return { type: 'checkbox', reads: { how: 'box' }, notes: signNotes(options, 'check', 'greenBright') };
    case 'date': return plain('date', 'day', { format: dateFormatOf(options) });
    case 'dateTime': return plain('dateTime', 'time', { format: dateFormatOf(options), hour12: isTwelveHours(options), timeZone: zoneOf(options) }, zoneNotes(options));
    case 'multipleAttachments': return plain('attachment', 'files');
    case 'singleSelect': case 'multipleSelects': case 'externalSyncSource': return selectOf(there);
    case 'singleCollaborator': return { type: 'singleUser', options: { notify: true }, reads: { how: 'people', many: false } };
    case 'multipleCollaborators': return { type: 'multiUser', options: { notify: true }, reads: { how: 'people', many: true } };
    case 'multipleRecordLinks': {
      const link = linkOf(there, around.table, around.tables);
      if (!link) return asText(phrase('It linked to a table that this token can’t read, so only the IDs of the records are there.'));
      return { type: 'link', options: { ...link.options, single: link.prefersOne }, reads: { how: 'links', prefersOne: link.prefersOne }, notes: link.notes };
    }
    case 'formula': case 'rollup': case 'count': case 'lookup': case 'multipleLookupValues': return workedOut(there, around);
    case 'autoNumber': return numberingOf(there, around);
    case 'createdTime': { const { looks, notes } = momentOf(options); return { type: 'createdTime', options: looks, reads: { how: 'nothing' }, notes }; }
    case 'createdBy': return { type: 'createdBy', reads: { how: 'madeBy' } };
    case 'lastModifiedTime': case 'lastModifiedBy': return changedOf(there, around);
    case 'barcode': return { type: 'text', reads: { how: 'asText' }, notes: [phrase('It holds the text of the barcode. Which kind of barcode it was is not kept')] };
    case 'aiText': return { type: 'longText', options: LONG_TEXT, reads: { how: 'asText' }, notes: [phrase('It holds the last text that an AI wrote. No AI writes it again')] };
    case 'button': return {
      type: 'button', options: { label: [...there.name].slice(0, 30).join('').trim() || 'Go', color: 'blue', automationId: null }, reads: { how: 'nothing' }, // no text
      notes: [phrase('Airtable doesn’t say what this button did. Choose an automation for it')],
    };
    default: return asText(phrase('This program doesn’t know this type of field.'));
  }
}

/** `usual`: what everybody has who chose nothing. */
function signNotes(options: unknown, usualIcon: string, usualColor: string): Said[] {
  const [icon, color] = [textAt(options, 'icon') ?? usualIcon, textAt(options, 'color') ?? usualColor];
  return icon === usualIcon && color === usualColor ? [] : [phrase('It looks like any other field of this kind. Its own sign and colour are gone')];
}
function ratingOf(options: unknown): Made {
  const max = Math.min(10, Math.max(1, Math.trunc(numberAt(options, 'max') ?? 5)));
  return { type: 'rating', options: { max }, reads: { how: 'number' }, notes: signNotes(options, 'star', 'yellowBright') };
}
function selectOf({ type, options }: FieldThere): Made {
  const choices = choicesOf(options);
  const many = type === 'multipleSelects';
  if (!choices) return asText(phrase('A field has at most 2,000 options here.'));
  const names = quoted(choices.renamed.slice(0, 5).map((name) => name.slice(0, 60)));
  const notes = choices.renamed.length > 0 ? [phrase('Options with an empty, too long or repeated name have another one now: {names}', { names })] : [];
  if (type === 'externalSyncSource') notes.push(phrase('Airtable filled this field from another base. Here it is a select that nobody fills by itself'));
  return { type: many ? 'multiSelect' : 'singleSelect', options: { options: choices.options }, reads: { how: 'choices', ids: choices.ids, many }, notes };
}
function workedOut(there: FieldThere, { table, tables, fieldKind, timeZone }: PlanAround): Made {
  const isLink = (id: string): boolean => { const field = table.fields.find((one) => one.id === id); return field?.type === 'multipleRecordLinks' && linkOf(field, table, tables) !== null; };
  const plan = computedOf(there, { fieldKind, isLink, timeZone });
  if ('refused' in plan) return asText({ text: '{why}.', values: { why: asValue(plan.refused) } });
  return { type: plan.type, options: plan.options, reads: { how: 'result' }, compare: true, notes: plan.notes };
}
/** Each record has one number here, so a second field of this kind is a number like any other. */
function numberingOf(there: FieldThere, { table }: PlanAround): Made {
  if (table.fields.find((field) => field.type === 'autoNumber')?.id === there.id) return { type: 'autonumber', reads: { how: 'recordNumber' } };
  return plain('number', 'number', { precision: 0, allowNegative: true }, [phrase('A table has one count of its records here, and another field has it already. New records get no number in this one')]);
}
const WORKED_OUT: ReadonlySet<string> = new Set(['formula', 'rollup', 'count', 'lookup', 'multipleLookupValues', 'createdTime', 'createdBy', 'lastModifiedTime', 'lastModifiedBy', 'autoNumber', 'button', 'manualSort']);
/** When a record was made or changed. */
function momentOf(options: unknown): { looks: { withTime: boolean; timeZone: string | null }; notes: Said[] } {
  const [withTime, shown] = [textAt(options, 'result', 'type') !== 'date', at(options, 'result', 'options')];
  return { looks: { withTime, timeZone: zoneOf(shown) }, notes: withTime ? zoneNotes(shown) : [] };
}
/** "Last modified", of the whole record or of certain fields. */
function changedOf(there: FieldThere, { table }: PlanAround): Made {
  const isTime = there.type === 'lastModifiedTime';
  const named = listAt(there.options, 'referencedFieldIds').filter((id): id is string => typeof id === 'string');
  const watched = named.flatMap((id): Id<'field'>[] => { const field = table.fields.find((one) => one.id === id); return field && !WORKED_OUT.has(field.type) ? [idFor('field', id)] : []; });
  const isWatched = watched.length > 0;
  const notes = named.length > 0 && !isWatched ? [phrase('It looked at fields that can’t be watched here, so it looks at the whole record now')] : [];
  const watching = { watchedFieldIds: isWatched ? watched : null };
  const { looks, notes: more } = momentOf(there.options);
  return isTime
    ? { type: 'modifiedTime', options: { ...looks, ...watching }, reads: { how: 'changedAt', isWatched }, notes: [...notes, ...more] }
    : { type: 'modifiedBy', options: watching, reads: { how: 'changedBy', isWatched }, notes };
}

/** All fields of a table, and what counts for many of them at once. */
export function planFields(around: PlanAround): PlannedField[] {
  const { table, left } = around;
  const most = PARCEL_LIMITS.fields;
  if (table.fields.length > most) {
    left.add({ where: table.name, what: 'field', how: 'missing', why: phrase('A table takes {most} fields', { most: String(most) }), count: table.fields.length - most, original: table.fields.slice(most).map((field) => field.name) });
  }
  const fields = table.fields.slice(0, most).flatMap((field) => planField(field, around) ?? []);
  const over = fields.filter(({ field }) => COMPUTED_TYPES.has(field.type) && field.type !== 'formula');
  if (over.length > 0) {
    left.add({
      where: table.name, what: 'other', how: 'changed', count: over.length, original: over.map(({ field }) => field.name),
      why: phrase('Airtable doesn’t say whether a lookup, rollup or count only takes some of the linked records. If one does, its results are different here, and the comparison shows it'),
    });
  }
  return fields;
}
