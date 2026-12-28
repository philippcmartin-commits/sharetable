import { phrase } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { FormulaSyntaxError } from './tokens.ts';
import { fieldPlaces } from './parse.ts';

function replaceFields(source: string, change: (name: string, at: number) => string | null): string {
  let result = '';
  let done = 0;
  for (const { name, start, end } of fieldPlaces(source)) {
    const text = change(name, start);
    if (text === null) continue;
    result += source.slice(done, start) + text;
    done = end;
  }
  return result + source.slice(done);
}

/**
 * Formulas are stored with field IDs, so renaming a field breaks nothing. Spaces and brackets stay as they were typed.
 * `keep` are words with their own meaning, such as "values" in a rollup.
 */
export const toStoredFormula = (source: string, idOf: (nameOrId: string) => Id<'field'> | null, keep: ReadonlySet<string> = new Set()): string =>
  replaceFields(source, (name, at) => {
    if (keep.has(name.toLowerCase())) return null;
    const id = idOf(name);
    if (!id) throw new FormulaSyntaxError(phrase('There is no field with this name'), at);
    return `{${id}}`;
  });

/** Where a place in the stored text is in the text that was typed, for telling somebody where a formula is wrong. */
export function typedPosition(source: string, stored: string, at: number): number {
  const typed = fieldPlaces(source);
  let shift = 0;
  for (const [index, field] of fieldPlaces(stored).entries()) {
    const same = typed[index];
    if (!same || field.start >= at) break;
    if (at < field.end) return same.start;
    shift = same.end - field.end;
  }
  return Math.min(source.length, at + shift);
}

/** For the editor. `nameOf` gives null for a field the reader may not see or that is gone; its ID stays then. */
export const toShownFormula = (stored: string, nameOf: (id: string) => string | null): string =>
  replaceFields(stored, (id) => { const name = nameOf(id); return name === null ? null : `{${name.replace(/[\\}]/g, '\\$&')}}`; });
