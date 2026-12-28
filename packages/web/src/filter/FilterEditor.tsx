import { useContext, useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Condition, FilterGroup, TableDescription } from '@sharetable/shared';
import { IconButton } from '../parts/Button.tsx';
import { Select } from '../parts/Select.tsx';
import { complete, firstProblem, newCondition, operatorsOf } from './conditions.ts';
import type { Problem } from './conditions.ts';
import { ConditionLine } from './ConditionLine.tsx';
import type { OtherValues } from './ConditionLine.tsx';
import { FilterFormContext } from './filterForm.ts';
import { GroupEditor } from './GroupEditor.tsx';
import type { AroundCondition } from './GroupEditor.tsx';
import styles from './FilterEditor.module.css';

const EMPTY: FilterGroup = { match: 'all', items: [] };
interface Shared { base: BaseDescription; table: TableDescription; /** Where there is a person: views, pages and access rules. */ mayUseMe: boolean; others?: OtherValues }
/**
 * Conditions on the fields of a table, with "all" and "any", nested. Half-written ones stay here, and `onChange` only gets what is complete. null: every record.
 * A form asks before it saves (`filterForm.ts`). `keepsAll`: for a draft, which may have gaps and must not lose what is half-written.
 */
export function FilterEditor({ filter, none = t('All records are shown.'), keepsAll = false, onChange, ...shared }: Shared & {
  filter: FilterGroup | null; none?: string; keepsAll?: boolean; onChange: (filter: FilterGroup | null) => void;
}) {
  const { base, table } = shared;
  const [written, setDraft] = useState<FilterGroup>(filter ?? EMPTY);
  // Whoever keeps everything can also take it back, and then the editor has to follow.
  const draft = keepsAll ? filter ?? EMPTY : written;
  const [problem, setProblem] = useState<Problem | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const form = useContext(FilterFormContext);
  const latest = useRef<() => boolean>(() => true);
  latest.current = () => {
    const found = firstProblem(draft, base);
    setProblem(found);
    // no text
    if (found) editor.current?.querySelector<HTMLElement>(`[data-value="${found.path}"] :is(input, select, button)`)?.focus();
    return found === null;
  };
  useEffect(() => form?.add(() => latest.current()), [form]);
  const change = (next: FilterGroup): void => {
    setDraft(next);
    setProblem(null);
    if (keepsAll) { onChange(next.items.length > 0 ? next : null); return; }
    const [before, after] = [complete(draft, base), complete(next, base)];
    if (JSON.stringify(before) !== JSON.stringify(after)) onChange(after);
  };
  const usable = table.fields.filter((field) => operatorsOf(field, base).length > 0);
  const first = usable.find(({ id }) => id === table.primaryFieldId) ?? usable[0];
  return (
    <div ref={editor}>
      <GroupEditor<Condition> group={draft} onChange={change} kind={{ none, problem, make: () => (first ? newCondition(first, base) : null),
        draw: (condition, around) => <FieldCondition {...shared} {...around} condition={condition} usable={usable} /> }} />
    </div>
  );
}
function FieldCondition({ base, table, mayUseMe, others, condition, usable, path, message, onChange, onRemove }: Shared & AroundCondition<Condition> & { condition: Condition; usable: TableDescription['fields'] }) {
  const field = table.fields.find(({ id }) => id === condition.fieldId);
  if (!field) return <div className={styles['condition']}><p>{t('A field that you can\'t see')}</p><IconButton icon="cross" label={t('Remove this condition')} onClick={onRemove} /></div>;
  const left = (
    <Select label={t('Field')} value={field.id} options={usable.map(({ id, name }) => [id, name])}
      onChange={(id) => { const next = usable.find((one) => one.id === id); if (next) onChange(newCondition(next, base)); }} />
  );
  return <ConditionLine base={base} field={field} left={left} name={field.name} operator={condition.operator} value={condition.value} mayUseMe={mayUseMe} others={others} path={path} message={message}
    onChange={(rest) => { onChange({ fieldId: condition.fieldId, ...rest }); }} onRemove={onRemove} />;
}
