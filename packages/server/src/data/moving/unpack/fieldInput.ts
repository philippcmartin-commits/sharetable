import { fieldInputSchema, phrase, saidIn } from '@sharetable/shared';
import type { Field, FieldInput, FieldType, Said } from '@sharetable/shared';
import { asValue } from '../../../language/said.ts';

/** What a request may say about these types. The rest of the stored options is worked out by the server. */
const TAKEN: Partial<Record<FieldType, readonly string[]>> = {
  link: ['tableId', 'single'], formula: ['formula', 'timeZone', 'format'], count: ['linkFieldId', 'filter'], lookup: ['linkFieldId', 'targetFieldId', 'filter'],
  rollup: ['linkFieldId', 'targetFieldId', 'filter', 'formula', 'timeZone', 'format'],
};

/** Stored options as a request would send them, checked like one. `why`: what is wrong. */
export function inputFrom({ name, description, type, options }: Pick<Field, 'name' | 'description' | 'type'> & { options: unknown }): FieldInput | { why: Said } {
  const taken = TAKEN[type];
  const given = typeof options === 'object' && options !== null ? options : {};
  const wanted = taken ? Object.fromEntries(Object.entries(given).filter(([key]) => taken.includes(key))) : { ...given };
  const parsed = fieldInputSchema.safeParse({
    name, description, type,
    // The other side of a link comes with its own table, and the automation of a button is only there later.
    options: type === 'link' ? { ...wanted, withReverse: false } : type === 'button' ? { ...wanted, automationId: null } : wanted,
  });
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const problem = unfit(parsed.error);
  return { why: issue && issue.path.length > 0 ? { text: '{problem} ({path})', values: { problem, path: issue.path.join('.') } } : problem };
}
/** What a schema says first about settings from a parcel. */
export function unfit({ issues: [issue] }: { issues: readonly { message: string; params?: unknown }[] }): Said {
  if (!issue) return phrase('The settings are not valid');
  return asValue(saidIn(issue));
}
