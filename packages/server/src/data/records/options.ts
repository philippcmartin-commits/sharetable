import { AppError, newId, nextOptionColor, phrase } from '@sharetable/shared';
import type { Field } from '@sharetable/shared';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { needMayAddOptions } from '../syncs/limits.ts';

const MAX_OPTIONS = 2000;
export type SelectField = Extract<Field, { type: 'singleSelect' | 'multiSelect' }>;

/** The field with options it doesn't have yet. "New" and "new" in one request become one option. */
export function withOptions(field: SelectField, names: readonly string[]): SelectField {
  const unique = [...new Map([...names].reverse().map((name) => [name.toLowerCase(), name])).values()].reverse();
  const { options } = field.options;
  if (options.length + unique.length > MAX_OPTIONS) throw new AppError('invalidValue', phrase('A field has at most {most} options', { most: String(MAX_OPTIONS) }));
  const added = unique.map((name, index) => ({ id: newId('option'), name, color: nextOptionColor(options.length + index) }));
  return { ...field, options: { ...field.options, options: [...options, ...added] } } as SelectField;
}
export function addOptions(stage: Stage, field: SelectField, names: readonly string[]): void {
  needMayAddOptions(stage.db, field);
  const changed = withOptions(field, names);
  prepared(stage.db, 'UPDATE fields SET options = ? WHERE id = ?').run(JSON.stringify(changed.options), field.id);
  stage.replaceField(changed);
  stage.newOptions.push({ fieldId: field.id, names });
}
