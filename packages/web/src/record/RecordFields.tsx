import { useState } from 'react';
import type { FormEvent } from 'react';
import { tCount } from '@toastable/shared';
import type { BaseDescription, FieldDescription, TableDescription } from '@toastable/shared';
import { orderedFields } from '../grid/columns.ts';
import type { GridConfig } from '../grid/columns.ts';
import { useStore } from '../state/store.ts';
import { pendingKey } from '../table/Changes.ts';
import { unsettled } from '../table/unsettled.ts';
import { FieldValue } from './FieldValue.tsx';
import type { FieldValueProps } from './FieldValue.tsx';
import styles from './RecordFields.module.css';
import { typedValue } from './showing.ts';
import type { Typed } from './useHidden.ts';

interface Props extends Omit<FieldValueProps, 'field'> {
  base: BaseDescription; table: TableDescription; shown: GridConfig['fields']; /** By a condition, for this record. */ hidden: ReadonlySet<string>; onTyped: (typed: Typed | null) => void;
}
/** Every field that the person can read. Those that the view hides are folded away, and those that a condition hides aren't there at all. */
export function RecordFields({ base, table, shown, hidden, onTyped, ...rest }: Props) {
  const { record } = rest;
  /** Somebody is in it. */ const [held, setHeld] = useState<string | null>(null);
  const { unsaved } = useStore(unsettled);
  // A field doesn't vanish under somebody's hands, and not with something in it that is saved nowhere.
  const isThere = (id: string): boolean => !hidden.has(id) || held === id || unsaved.some(({ key }) => key === pendingKey(record.id, id));
  const all = orderedFields(table, shown).filter(({ field }) => isThere(field.id));
  const folded = all.filter((one) => one.hidden);
  const onChange = (field: FieldDescription, { target }: FormEvent): void => {
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) onTyped({ recordId: record.id, fieldId: field.id, value: typedValue(field, base, target.value) });
  };
  const draw = (some: typeof all) => some.map(({ field }) => (
    <div key={field.id} onFocus={() => { setHeld(field.id); }} onChange={(event) => { onChange(field, event); }}
      onBlur={({ currentTarget, relatedTarget }) => { if (!currentTarget.contains(relatedTarget)) { setHeld(null); onTyped(null); } }}><FieldValue base={base} table={table} field={field} {...rest} /></div>
  ));
  return (
    <div className={styles['fields']}>
      {draw(all.filter((one) => !one.hidden))}
      {folded.length > 0 && <details><summary>{tCount(folded.length, '{count} field hidden in this view', '{count} fields hidden in this view')}</summary><div className={styles['fields']}>{draw(folded)}</div></details>}
    </div>
  );
}
