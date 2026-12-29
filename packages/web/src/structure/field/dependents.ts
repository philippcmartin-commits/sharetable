import { workedAs } from '@toastable/shared';
import type { BaseDescription, FieldDescription, FilterGroup } from '@toastable/shared';
import { conditionsIn } from '../../table/viewConfig.ts';
import { fieldsUsedIn } from '../../table/viewFields.ts';
import { namesInFormula } from './formulaNames.ts';

interface Dependent { id: string; name: string; table: string }
/** `other`: the field on the other side of a link, which goes to the trash together with this one. */
interface Dependents { fields: Dependent[]; views: Dependent[]; other: Dependent | null }

/** What stops working or changes without this field, as far as this person can see it. Fields in between are not followed any further. */
export function dependentsOf(base: Pick<BaseDescription, 'tables'>, field: FieldDescription): Dependents {
  const all = base.tables.flatMap((table) => table.fields.map((one) => ({ one, table: table.name })));
  const reverseId = field.type === 'link' ? field.options.reverseFieldId : null;
  const other = all.find(({ one }) => one.id === reverseId);
  const gone = other ? [field, other.one] : [field];
  const isUser = (one: FieldDescription): boolean => !gone.some(({ id }) => id === one.id) && gone.some((lost) => uses(one, lost));
  const ids = new Set(gone.map(({ id }) => id));
  return {
    fields: all.filter(({ one }) => isUser(one)).map(({ one, table }) => ({ id: one.id, name: one.name, table })),
    views: base.tables.flatMap((table) => table.views.filter(({ config }) => config && [...fieldsUsedIn(config)].some((id) => ids.has(id))).map(({ id, name }) => ({ id, name, table: table.name }))),
    other: other ? { id: other.one.id, name: other.one.name, table: other.table } : null,
  };
}
function uses(one: FieldDescription, { id, name, tableId }: FieldDescription): boolean {
  const inFilter = (filter: FilterGroup | null): boolean => conditionsIn(filter).some(({ fieldId }) => fieldId === id);
  const user = workedAs(one);
  switch (user.type) {
    // Upper and lower case don't differ in formulas.
    case 'formula': return user.tableId === tableId && [...namesInFormula(user.options.formula)].some((one) => one.toLowerCase() === name.toLowerCase());
    case 'lookup': case 'rollup': return user.options.linkFieldId === id || user.options.targetFieldId === id || inFilter(user.options.filter);
    case 'count': return user.options.linkFieldId === id || inFilter(user.options.filter);
    case 'modifiedTime': case 'modifiedBy': return user.options.watchedFieldIds?.includes(id) ?? false;
    default: return false;
  }
}
