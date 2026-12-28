import { t } from '@sharetable/shared';
import type { Expression, FieldDescription, Id } from '@sharetable/shared';
import { fieldIn } from '../../fields/look.ts';
import { sourceOf } from '../../filter/conditions.ts';
import { shapeOf } from '../values/scope.ts';
import type { Scope } from '../values/scope.ts';
import { UNKNOWN, itemOf } from '../values/shapes.ts';

/** An invented field that behaves like the value on the left side, so a condition about it offers the same questions as one about a field. The runner does the same. */
export function standInFor(left: Expression | null | undefined, scope: Scope): FieldDescription {
  const shape = (left && shapeOf(left, scope)) ?? UNKNOWN;
  const isList = shape.is === 'list';
  const one = itemOf(shape);
  const make = (type: string, options: unknown = {}): FieldDescription => ({ id: 'fldLeft', tableId: 'tblLeft', name: t('this value'), description: '', type, options, access: 'read',
    revision: '' }) as unknown as FieldDescription;
  const result = (kind: string): FieldDescription => make('formula', { formula: '', timeZone: scope.base.timeZone, result: kind });
  switch (one.is) {
    case 'number': return isList ? result('list') : make('number', { precision: 0, allowNegative: true });
    case 'yesNo': return isList ? result('list') : make('checkbox');
    case 'day': return isList ? result('list') : make('date', { format: 'local' });
    case 'moment': return isList ? result('list') : make('dateTime', { format: 'local', hour12: false, timeZone: null });
    case 'person': return make(isList ? 'multiUser' : 'singleUser');
    case 'file': return make('attachment');
    case 'record': return one.tableId ? make('link', { tableId: one.tableId, reverseFieldId: null, side: 'from', single: !isList }) : make('text');
    case 'option': return make(isList ? 'multiSelect' : 'singleSelect', { options: optionsOf(one.fieldId, scope) });
    default: return isList ? result('list') : make('text');
  }
}
export function optionsOf(fieldId: Id<'field'>, { base }: Pick<Scope, 'base'>): { id: string; name: string; color: string }[] {
  const field = fieldIn(base, fieldId);
  const source = field && sourceOf(field, base);
  return source?.type === 'singleSelect' || source?.type === 'multiSelect' ? source.options.options : [];
}
