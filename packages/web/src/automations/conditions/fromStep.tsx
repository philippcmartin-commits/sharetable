import { t } from '@toastable/shared';
import type { Expression, FieldDescription } from '@toastable/shared';
import type { OtherValues } from '../../filter/ConditionLine.tsx';
import { dayZoneOf } from '../../fields/zones.ts';
import { itemOf, shapeOfField } from '../values/shapes.ts';
import type { Scope } from '../values/scope.ts';
import { ValueField } from '../values/ValueField.tsx';

/** A right side that comes from the automation. The zone says which day a moment means. */
interface FromStep { expr: Expression | null; timeZone: string | null }
const isFromStep = (value: unknown): value is FromStep => typeof value === 'object' && value !== null && 'expr' in value;
const isDate = (field: FieldDescription, { base }: Scope): boolean => ['day', 'moment'].includes(itemOf(shapeOfField(field, base)).is);
export const valuesFrom = (scope: Scope): OtherValues => ({
  label: t('Compare with a value from the automation'), isOne: isFromStep,
  begin: (field) => ({ expr: null, timeZone: isDate(field, scope) ? dayZoneOf(field, scope.base) : null }),
  draw: ({ field, value, onChange }) => (
    <ValueField label={t('Value from the automation')} scope={scope} target={{ takes: 'field', field }} value={isFromStep(value) ? value.expr : null} placeholder={t('Text or a value')}
      onChange={(expr) => { onChange({ expr, timeZone: isDate(field, scope) ? dayZoneOf(field, scope.base) : null } satisfies FromStep); }} />
  ),
});
