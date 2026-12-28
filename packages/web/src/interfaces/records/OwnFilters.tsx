import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Condition, FieldDescription, Id, Operator, TableDescription } from '@sharetable/shared';
import { isByLink } from '../../api/linkDoor.ts';
import { newCondition, operatorName, operatorsOf, problemOf, valueKind, withOperator } from '../../filter/conditions.ts';
import { ValueInput } from '../../filter/ValueInput.tsx';
import { Button } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { Popover } from '../../parts/Popover.tsx';
import { Select } from '../../parts/Select.tsx';
import { filterWords } from '../filterWords.ts';
import { withCondition } from '../ownFilter.ts';
import type { OwnFilter } from '../ownFilter.ts';
import styles from './OwnFilters.module.css';

interface Props {
  base: BaseDescription; table: TableDescription; /** Those that the page offers, and others that are set. */ fieldIds: readonly Id<'field'>[]; filter: OwnFilter;
  /** `isMore`: it goes on with the change before, so "back" leads to what was there before both. */ onChange: (filter: Condition[], isMore: boolean) => void;
}
/** One button for each field that the page can be narrowed down by. It says what is chosen. */
export function OwnFilters({ base, table, fieldIds, filter, onChange }: Props) {
  const [open, setOpen] = useState<{ fieldId: Id<'field'>; anchor: Element } | null>(null);
  const hasBegun = useRef(false);
  const ids = [...new Set([...fieldIds, ...filter.map(({ fieldId }) => fieldId)])];
  const fields = ids.flatMap((id) => table.fields.find((field) => field.id === id) ?? []).filter((field) => questionsFor(field, base).length > 0);
  if (fields.length === 0) return null;
  const now = fields.find(({ id }) => id === open?.fieldId);
  const choose = (fieldId: Id<'field'>, condition: Condition | null): void => { onChange(withCondition(filter, fieldId, condition), hasBegun.current); hasBegun.current = true; };
  return (
    <div role="group" aria-label={t('Filters')} className={styles['filters']}>
      {fields.map((field) => {
        const condition = filter.find(({ fieldId }) => fieldId === field.id);
        return (
          <button key={field.id} type="button" className={styles['filter']} data-on={condition ? '' : undefined} aria-haspopup="dialog" aria-expanded={open?.fieldId === field.id}
            onClick={(event) => { hasBegun.current = false; setOpen({ fieldId: field.id, anchor: event.currentTarget }); }}>
            <span>{field.name}{condition && <>: <b>{filterWords(condition, field, base)}</b></>}</span><Icon name="down" size={12} />
          </button>
        );
      })}
      {filter.length > 0 && <Button look="quiet" onClick={() => { onChange([], false); }}>{t('Clear|filter')}</Button>}
      {open && now && (
        <Popover anchor={open.anchor} label={t('Filter by {field}', { field: now.name })} onClose={() => { setOpen(null); }}>
          <Panel key={now.id} base={base} field={now} condition={filter.find(({ fieldId }) => fieldId === now.id)} onChange={(condition) => { choose(now.id, condition); }} />
        </Popover>
      )}
    </div>
  );
}
function Panel({ base, field, condition, onChange }: { base: BaseDescription; field: FieldDescription; condition: Condition | undefined; onChange: (condition: Condition | null) => void }) {
  const questions = questionsFor(field, base);
  const [draft, setDraft] = useState<Condition>(() => condition ?? firstFor(field, base));
  const change = (next: Condition): void => {
    setDraft(next);
    // What isn't finished doesn't count yet.
    const isWhole = problemOf(next, base) === null;
    if (isWhole || condition) onChange(isWhole ? next : null);
  };
  return (
    <div className={styles['panel']}>
      <Select<Operator> label={t('Condition')} value={draft.operator} options={questions.map((one) => [one,
        operatorName(one, valueKind(field, one, base))])} onChange={(operator) => { change(withOperator(draft, operator, field, base)); }} />
      <ValueInput key={draft.operator} base={base} field={field} operator={draft.operator} kind={valueKind(field, draft.operator, base)} value={draft.value} mayUseMe
        onChange={(value) => { const { value: _, ...rest } = draft; change(value === undefined ? rest : { ...rest, value }); }} />
      {condition ? <Button look="quiet" onClick={() => { onChange(null); setDraft(firstFor(field, base)); }}>{t('Clear|filter')}</Button>
        : problemOf(draft, base) === null && <Button onClick={() => { onChange(draft); }}>{t('Use|verb')}</Button>}
    </div>
  );
}
/** Without those that ask for a record of another table: a page shows nothing of that table, so there is nothing to choose from. With a link there are no people to choose from either. */
const questionsFor = (field: FieldDescription, base: BaseDescription): readonly Operator[] => operatorsOf(field, base).filter((operator) => {
  const kind = valueKind(field, operator, base);
  return kind !== 'records' && !(kind === 'people' && isByLink(base.id));
});
function firstFor(field: FieldDescription, base: BaseDescription): Condition {
  const first = newCondition(field, base);
  const [other] = questionsFor(field, base);
  return other && valueKind(field, first.operator, base) === 'records' ? withOperator(first, questionsFor(field, base).find((one) => one === 'contains') ?? other, field, base) : first;
}
