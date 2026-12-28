import { fieldsInForm, viewConfigSchema } from '@sharetable/shared';
import type { Field, FieldDefault, FormConfig, Id } from '@sharetable/shared';
import type { BaseSchema } from '../memory/schema.ts';

/** A field as it was. Name and options are what a link shows; the type says whether an answer still fits. */
type CopiedField = Pick<Field, 'id' | 'tableId' | 'name' | 'type' | 'options'> & { /** Only of a question that begins with it. */ default?: FieldDefault };
/** What a link shows: the form from the moment it was published, with all fields it uses, also those of linked tables. */
export interface FormCopy { tableId: Id<'table'>; form: FormConfig; fields: CopiedField[] }

export function copyOf({ tableId, form }: Pick<FormCopy, 'tableId' | 'form'>, schema: BaseSchema): FormCopy {
  const { own, linked } = fieldsInForm(form.fields);
  const beginning = new Set(form.fields.filter(({ asked, defaultValue }) => asked && defaultValue === undefined).map(({ fieldId }) => fieldId));
  const ids = new Set([...own, ...[...linked.values()].flatMap((one) => [...one])]);
  const fields = [...ids].flatMap((id): CopiedField[] => {
    const field = schema.fields.get(id);
    const begins = beginning.has(id) ? schema.defaults.get(id) : undefined;
    return field ? [{ id, tableId: field.tableId, name: field.name, type: field.type, options: field.options, ...(begins ? { default: begins } : {}) }] : [];
  });
  return { tableId, form, fields };
}

/** null: it can't be read any more. */
export function readCopy(text: string): FormCopy | null {
  const stored = JSON.parse(text) as Partial<FormCopy>;
  const config = viewConfigSchema.safeParse({ ...stored.form, type: 'form' });
  if (!config.success || config.data.type !== 'form' || !stored.tableId || !Array.isArray(stored.fields)) return null;
  return { tableId: stored.tableId, form: config.data, fields: stored.fields };
}

/** The field still takes the answers it took when the form was published. */
export function stillFits(copied: CopiedField | undefined, now: Field | undefined): now is Field {
  if (!copied || !now || copied.type !== now.type || copied.tableId !== now.tableId) return false;
  return now.type !== 'link' || now.options.tableId === (copied.options as typeof now.options).tableId;
}
/** With the name and the options of the copy, as far as they still exist. What came later is not public until somebody publishes again. */
export function asCopied(copied: CopiedField, now: Field): Field {
  const { name } = copied;
  if (now.type !== 'singleSelect' && now.type !== 'multiSelect') return { ...now, name };
  const left = new Set(now.options.options.map((option) => option.id));
  return { ...now, name, options: { options: (copied.options as typeof now.options).options.filter((option) => left.has(option.id)) } };
}
