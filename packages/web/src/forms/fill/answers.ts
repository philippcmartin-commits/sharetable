import { t } from '@sharetable/shared';
import type { Field, FormQuestion, StoredCell } from '@sharetable/shared';
import { editableNumber, readNumber } from '../../fields/editors/NumberEditor.tsx';
import { lookOf } from '../../fields/look.ts';
import type { Look } from '../../fields/look.ts';
import { clockOf, momentOf } from '../../fields/moments.ts';
import type { Named } from './way.ts';

/** A file that was added. `id`: it has arrived. `share`: how much of it is on its way. */
export interface AddedFile { key: string; name: string; size: number; type: string; id: string | null; share: number; problem: string | null }
/** What somebody has put into a question, as they wrote it, so that nothing is lost that can't be read yet. */
export type Answer =
  | { as: 'text'; text: string } | { as: 'tick'; isOn: boolean } | { as: 'stars'; stars: number }
  /** `isHalf`: the input has something in it that is no whole day or time. */ | { as: 'day'; day: string; time: string; isHalf: boolean;
    /** What day and time were made from, until somebody writes. A time that comes twice when clocks change says less. */ moment?: string }
  | { as: 'chosen'; chosen: readonly Named[] } | { as: 'files'; files: readonly AddedFile[] };
export type Answers = ReadonlyMap<string, Answer>;
/** A cell as the server would save it, or why there is none. */
type Reading = { cell: StoredCell } | { problem: string };

/** A form knows no other tables, and none of the fields that can be asked looks at one. */
export const lookOfQuestion = ({ field }: FormQuestion, timeZone: string): Look => lookOf(field as Field, { timeZone, tables: [] });
export const labelOf = ({ label, field }: Pick<FormQuestion, 'label' | 'field'>): string => label || field.name;
const optionsOf = ({ field }: FormQuestion): readonly Named[] => (field.type === 'singleSelect' || field.type === 'multiSelect' ? field.options.options : []);

export function blankAnswer({ field }: Pick<FormQuestion, 'field'>): Answer {
  switch (field.type) {
    case 'checkbox': return { as: 'tick', isOn: false };
    case 'rating': return { as: 'stars', stars: 0 };
    case 'date': case 'dateTime': return { as: 'day', day: '', time: '', isHalf: false };
    case 'singleSelect': case 'multiSelect': case 'singleUser': case 'multiUser': case 'link': return { as: 'chosen', chosen: [] };
    case 'attachment': return { as: 'files', files: [] };
    default: return { as: 'text', text: '' };
  }
}
/** What is filled in when the form opens: what the builder suggests, or nothing. */
export function firstAnswer(question: FormQuestion, timeZone: string): Answer {
  const blank = blankAnswer(question);
  const value: unknown = question.defaultValue;
  if (value === undefined || value === null) return blank;
  switch (blank.as) {
    case 'tick': return { as: 'tick', isOn: value === true };
    case 'stars': return { as: 'stars', stars: Number(value) || 0 };
    case 'day': {
      return dayAnswer(question, String(value), timeZone) ?? blank;
    }
    case 'chosen': {
      const known = optionsOf(question);
      return { as: 'chosen', chosen: [value].flat().flatMap((one) => (typeof one === 'string' ? known.filter(({ id }) => id === one).map(({ id, name }) => ({ id, name })) : isNamed(one) ? [{ id: one.id, name: one.name }] : [])) };
    }
    case 'files': return blank;
    case 'text': return { as: 'text', text: typeof value === 'number' ? editableNumber(value, lookOfQuestion(question, timeZone)) : String(value) };
  }
}
/** null: this is no moment, or the browser can't say what clocks show then. */
export function dayAnswer(question: Pick<FormQuestion, 'field'>, value: string, timeZone: string): Answer | null {
  if (question.field.type === 'date') return { as: 'day', day: value, time: '', isHalf: false };
  const clock = clockOf(value, zoneOf(question, timeZone));
  return clock && { as: 'day', ...clock, isHalf: false, moment: value };
}
const isNamed = (value: unknown): value is Named => typeof value === 'object' && value !== null && 'id' in value && 'name' in value;
const zoneOf = ({ field }: Pick<FormQuestion, 'field'>, timeZone: string): string => (field.type === 'dateTime' ? field.options.timeZone : null) ?? timeZone;

/** What is written, as the value it stands for. The server checks again. */
export function readAnswer(question: FormQuestion, answer: Answer, timeZone: string): Reading {
  const { field } = question;
  switch (answer.as) {
    case 'tick': return { cell: answer.isOn || null };
    case 'stars': return { cell: answer.stars || null };
    case 'day': return readDay(question, answer, timeZone);
    case 'chosen': {
      const ids = answer.chosen.map(({ id }) => id);
      return { cell: (field.type === 'singleSelect' || field.type === 'singleUser' ? ids[0] ?? null : ids.length > 0 ? ids : null) as StoredCell };
    }
    case 'files': return readFiles(answer.files);
    case 'text': {
      const look = lookOfQuestion(question, timeZone);
      if (look.as !== 'number' && look.as !== 'currency' && look.as !== 'percent' && look.as !== 'duration') return { cell: answer.text || null };
      const read = readNumber(answer.text, look);
      if ('problem' in read) return { problem: read.problem };
      if (field.type === 'number' && !field.options.allowNegative && Number(read.value) < 0) return { problem: t('This number can\'t be below 0') };
      return { cell: read.value as StoredCell };
    }
  }
}
function readDay({ field }: FormQuestion, { day, time, isHalf, moment }: Extract<Answer, { as: 'day' }>, timeZone: string): Reading {
  if (isHalf) return { problem: field.type === 'date' ? t('This date isn\'t complete') : t('This date or time isn\'t complete') };
  if (field.type === 'date') return { cell: day || null };
  if (!day && !time) return { cell: null };
  if (!day) return { problem: t('A date is missing') };
  if (!time) return { problem: t('A time is missing') };
  const cell = moment ?? momentOf(day, time, zoneOf({ field }, timeZone));
  return cell ? { cell } : { problem: t('This is not a date and time') };
}
function readFiles(files: readonly AddedFile[]): Reading {
  const failed = files.find(({ problem }) => problem !== null);
  if (failed) return { problem: t('{name} hasn\'t arrived. Try again or take it out.', { name: failed.name }) };
  if (files.some(({ id }) => id === null)) return { problem: t('Wait until all files have arrived') };
  return { cell: files.length > 0 ? files.map(({ id }) => id) as StoredCell : null };
}
