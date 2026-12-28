import type { Expression, FieldDescription, FieldWrite, Id } from '@sharetable/shared';
import { takesMany } from '../values/fitting.ts';

export type Writes = Readonly<Record<string, FieldWrite>>;
export const isAdding = (write: FieldWrite | undefined): write is { add: Expression } => write !== undefined && 'add' in write;
export const valueOf = (write: FieldWrite): Expression => (isAdding(write) ? write.add : write);
/** Nothing chosen: this clears the field when the step runs. */
export const CLEARED: Expression = { k: 'value', value: null };
export const isCleared = (write: FieldWrite): boolean => { const value = valueOf(write); return value.k === 'value' && value.value === null; };
export const withValue = (writes: Writes, fieldId: Id<'field'>,
  value: Expression | null): Writes => ({ ...writes, [fieldId]: isAdding(writes[fieldId]) ? { add: value ?? CLEARED } : value ?? CLEARED });
export const withAdding = (writes: Writes, fieldId: Id<'field'>, adds: boolean): Writes => { const write = writes[fieldId];
  return write ? { ...writes, [fieldId]: adds ? { add: valueOf(write) } : valueOf(write) } : writes; };
export const withoutField = (writes: Writes, fieldId: string): Writes => Object.fromEntries(Object.entries(writes).filter(([id]) => id !== fieldId));
/** Adding to what is there only means something where there can be several. */
export const mayAdd = (field: FieldDescription): boolean => takesMany(field) && field.type !== 'attachment';
