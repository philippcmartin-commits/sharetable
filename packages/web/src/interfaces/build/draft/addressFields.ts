import type { Id, TableDescription } from '@toastable/shared';
import { currentBase } from '../../../state/places.ts';

/** Texts in quotes, names in braces, and bare words that are no function. */
const PARTS = /"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|\{((?:\\.|[^}\\])*)\}?|([\p{L}_][\p{L}\p{N}_]*)(?!\s*\(|[\p{L}\p{N}_])/gu;
/** The fields that a formula reads, as somebody writes it. The server finds the same ones, and wants them in the list of the page. */
export function fieldsRead(formula: string, fields: TableDescription['fields']): Id<'field'>[] {
  const names = [...formula.matchAll(PARTS)].flatMap(([, inBraces, word]) => inBraces?.replace(/\\(.)/g, '$1') ?? word ?? []);
  const found = names.flatMap((name) => (fields.find((field) => field.name === name || field.id === name) ?? fields.find((field) => field.name.toLowerCase() === name.toLowerCase()))?.id ?? []);
  return [...new Set(found)];
}
/** In the base that is open. None of them while it isn't there. */
export const fieldsReadIn = (tableId: Id<'table'>, formula: string): Id<'field'>[] => fieldsRead(formula, currentBase()?.tables.find(({ id }) => id === tableId)?.fields ?? []);
