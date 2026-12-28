import type { BaseDescription, Condition, FilterGroup, Id, TableDescription } from '@sharetable/shared';
import { operatorsOf, problemOf } from '../filter/conditions.ts';

/** What a reader has narrowed a page down to: conditions that all have to be met. It stands in the address, so that "back" and a copied link know it. */
export type OwnFilter = readonly Condition[];

export function ownFilterText(filter: OwnFilter): string | null {
  return filter.length === 0 ? null : JSON.stringify(filter.map(({ fieldId, operator, value }) => (value === undefined ? [fieldId, operator] : [fieldId, operator, value])));
}
/** Somebody else can have written the address, or the page has changed since. What doesn't fit the fields of this page is left out, and the server checks the rest. */
export function readOwnFilter(text: string | null, base: BaseDescription, table: Pick<TableDescription, 'fields'>): Condition[] {
  const found = new Map<string, Condition>();
  for (const entry of listIn(text)) {
    if (!Array.isArray(entry)) continue;
    const [fieldId, operator, value] = entry as unknown[];
    const field = table.fields.find(({ id }) => id === fieldId);
    if (!field || !operatorsOf(field, base).some((one) => one === operator)) continue;
    const condition = { fieldId: field.id, operator, ...(value === undefined ? {} : { value }) } as Condition;
    if (isValue(value) && problemOf(condition, base) === null) found.set(`${field.id} ${condition.operator}`, condition);
  }
  return [...found.values()];
}
/** Something of it was left out, so that it lets more through than whoever wrote the address has seen. */
export const hasLost = (text: string | null, read: OwnFilter): boolean => text !== null && (read.length === 0 || read.length !== listIn(text).length);
function listIn(text: string | null): unknown[] {
  if (text === null) return [];
  try { const list: unknown = JSON.parse(text); return Array.isArray(list) ? list : []; } catch { return []; }
}
const isValue = (value: unknown): boolean => value === undefined || ['string', 'number', 'boolean'].includes(typeof value)
  || (Array.isArray(value) ? value.every((one) => typeof one === 'string') : typeof value === 'object' && value !== null);
export const asGroup = (filter: OwnFilter): FilterGroup | null => (filter.length === 0 ? null : { match: 'all', items: [...filter] });
/** The one condition on this field from now on. null: it doesn't count any more. */
export function withCondition(filter: OwnFilter, fieldId: Id<'field'>, condition: Condition | null): Condition[] {
  const at = filter.findIndex((one) => one.fieldId === fieldId);
  const others = filter.filter((one) => one.fieldId !== fieldId);
  return condition === null ? others : others.toSpliced(at < 0 ? others.length : at, 0, condition);
}
