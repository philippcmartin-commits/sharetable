import { newId } from '@sharetable/shared';
import type { FormQuestion, FormView } from '@sharetable/shared';

/** Invented questions. Each test asks for what it needs. */
export const options = { open: newId('option'), done: newId('option'), red: newId('option'), green: newId('option') };
const TYPES = {
  text: {}, longText: { rich: false }, number: { precision: 1, allowNegative: true }, currency: { precision: 2, symbol: '€' }, percent: { precision: 0 }, duration: { format: 'h:mm' }, rating: { max: 5 }, checkbox: {},
  singleSelect: { options: [{ id: options.open, name: 'Open', color: 'blue' }, { id: options.done, name: 'Done, really', color: 'green' }] },
  multiSelect: { options: [{ id: options.red, name: 'Red', color: 'red' }, { id: options.green, name: 'Green', color: 'green' }] },
  date: { format: 'iso' }, dateTime: { format: 'iso', hour12: false, timeZone: null }, singleUser: { notify: true }, multiUser: { notify: true }, attachment: {}, url: {}, email: {}, phone: {}, link: { single: false },
};
type AskedType = keyof typeof TYPES;
export function question(type: AskedType, more: Partial<Omit<FormQuestion, 'field'>> & { name?: string; options?: object } = {}): FormQuestion {
  const { name = type, options: own, fieldId = newId('field'), ...rest } = more;
  return { fieldId, required: false, help: '', showIf: null, hasChoices: type === 'link', field: { id: fieldId, name, type, options: { ...TYPES[type], ...own } }, ...rest } as FormQuestion;
}
export const formOf = (questions: FormQuestion[], more: Partial<FormView> = {}): FormView =>
  ({ title: 'T', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false, questions, timeZone: 'Europe/Berlin', files: { mostBytes: 1000, most: 3 }, ...more });
