import { useId } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Condition, FieldDescription, Operator } from '@sharetable/shared';
import { IconButton } from '../parts/Button.tsx';
import { Select } from '../parts/Select.tsx';
import { operatorName, operatorsOf, valueKind, withOperator } from './conditions.ts';
import { ValueInput } from './ValueInput.tsx';
import styles from './FilterEditor.module.css';

/** A right side that is no fixed value, for example one from an earlier step of an automation. Whoever offers it draws it. */
export interface OtherValues {
  /** On the button that changes between both. */ label: string; isOne: (value: unknown) => boolean; begin: (field: FieldDescription) => unknown;
  draw: (given: { field: FieldDescription; operator: Operator; value: unknown; onChange: (value: unknown) => void }) => ReactNode;
}
type Rest = Pick<Condition, 'operator' | 'value'>;
/** One condition: what is asked (`left`), how, and with what. `field` says which questions and values fit, even if the left side is none. */
export function ConditionLine({ base, field, left, name, operator, value, mayUseMe, others, path, message, onChange, onRemove }: Rest & {
  base: BaseDescription; field: FieldDescription; left: ReactNode; /** For the button that takes it away. */ name: string; mayUseMe: boolean; others?: OtherValues | undefined;
  path: string; message: string | null; onChange: (rest: Rest) => void; onRemove: () => void;
}) {
  const id = useId();
  const kind = valueKind(field, operator, base);
  const isOther = others?.isOne(value) === true;
  const put = (next: unknown): void => { onChange({ operator, ...(next === undefined ? {} : { value: next as NonNullable<Condition['value']> }) }); };
  const change = (next: Operator): void => {
    // A value from elsewhere fits every question that has a right side.
    const stays = isOther && !['none', 'period'].includes(valueKind(field, next, base));
    onChange(stays ? { operator: next, value } : withOperator<Rest>({ operator, value: isOther ? undefined : value }, next, field, base));
  };
  return (
    <div className={styles['condition']}>
      {left}
      <Select<Operator> label={t('Condition')} value={operator} options={operatorsOf(field, base).map((one) => [one, operatorName(one, valueKind(field, one, base))])} onChange={change} />
      <div role="group" aria-label={t('Value')} aria-describedby={message ? id : undefined} data-value={path} className={styles['value']}>
        {isOther && others ? others.draw({ field, operator, value, onChange: put })
          : <ValueInput key={`${field.id} ${operator}`} base={base} field={field} operator={operator} kind={kind} value={value} mayUseMe={mayUseMe} onChange={put} />}
      </div>
      {others && kind !== 'none' && kind !== 'period' && <IconButton icon="bolt" label={others.label} pressed={isOther} onClick={() => {
        const { value: fixed } = withOperator<Rest>({ operator: 'isEmpty' }, operator, field, base); put(isOther ? fixed : others.begin(field)); }} />}
      <IconButton icon="cross" label={t('Remove the condition on {name}', { name })} onClick={onRemove} />
      {message && <p id={id} role="alert" className={styles['problem']}>{message}</p>}
    </div>
  );
}
