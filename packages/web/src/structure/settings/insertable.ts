import { t } from '@sharetable/shared';
import type { FieldDescription } from '@sharetable/shared';
import { FIELD_NAMES } from '../../fields/fieldTypes.ts';
import { inBraces } from '../field/formulaNames.ts';
import { FUNCTION_TOPICS } from './functionList.ts';

/** `example` null: a field. `text` goes into the formula; `behind`: how many characters at its end stay behind the cursor. */
export interface Insertable { id: string; topic: string; label: string; help: string; example: string | null; text: string; behind: number }

const nameOf = (usage: string): string => usage.slice(0, usage.indexOf('('));
const FUNCTIONS: readonly Insertable[] = FUNCTION_TOPICS.flatMap(([topic, functions]) => functions.map(([usage, help, example]) => {
  const takesNothing = usage.endsWith('()');
  return { id: nameOf(usage), topic, label: usage, help, example, text: `${nameOf(usage)}()`, behind: takesNothing ? 0 : 1 };
}));
/** Functions about the record itself have no meaning in a rollup, which only knows the linked values. */
const ABOUT_RECORD: ReadonlySet<string> = new Set(['RECORD_ID', 'CREATED_TIME', 'LAST_MODIFIED_TIME']);

const VALUES: Insertable = { id: 'values', topic: t('Values'), label: 'values', help: t('The chosen field of all linked records'), example: 'SUM(values)', text: 'values', behind: 0 };
/** What can be put into a formula. `fields` null: it belongs to a rollup. */
export function insertables(fields: readonly FieldDescription[] | null): Insertable[] {
  if (!fields) return [VALUES, ...FUNCTIONS.filter(({ id }) => !ABOUT_RECORD.has(id))];
  return [...fields.filter(({ type }) => type !== 'button').map(({ id, name, type }) =>
    ({ id, topic: t('Fields'), label: name, help: FIELD_NAMES[type], example: null, text: inBraces(name), behind: 0 })), ...FUNCTIONS];
}
/** Those whose name has the text come first, then those whose explanation has it. */
export function searchInsertables(all: readonly Insertable[], text: string): Insertable[] {
  const wanted = text.trim().toLowerCase();
  if (wanted === '') return [...all];
  const inName = all.filter(({ label, example }) => (example === null ? label : nameOf(label) || label).toLowerCase().includes(wanted));
  return [...inName, ...all.filter((one) => !inName.includes(one) && one.help.toLowerCase().includes(wanted))];
}
/** The formula with something put in place of what is selected, and where the cursor stands then. */
export function inserted(formula: string, from: number, to: number, { text, behind }: Pick<Insertable, 'text' | 'behind'>): { formula: string; cursor: number } {
  // What was selected goes between the brackets of a function.
  const inside = behind > 0 ? formula.slice(from, to) : '';
  const put = behind > 0 ? `${text.slice(0, -behind)}${inside}${text.slice(-behind)}` : text;
  return { formula: `${formula.slice(0, from)}${put}${formula.slice(to)}`, cursor: from + put.length - behind };
}

/** Where the field, name or sign ends that begins at this character. */
export const wordEnd = (formula: string, at: number): number => at + (/^(\{(\\.|[^\\}])*\}|[\p{L}\p{N}_.]+|.)/su.exec(formula.slice(at))?.[0].length ?? 0);
