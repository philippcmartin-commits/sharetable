import { useContext, useState } from 'react';
import type { FormEvent } from 'react';
import { tCount } from '@toastable/shared';
import type { BaseDescription, FieldDescription, PageSource, TableDescription } from '@toastable/shared';
import { orderedFields } from '../grid/columns.ts';
import type { GridConfig } from '../grid/columns.ts';
import { names } from '../look/names.ts';
import { useStore } from '../state/store.ts';
import { pendingKey } from '../table/Changes.ts';
import { unsettled } from '../table/unsettled.ts';
import { ArrangingContext } from './arranging.ts';
import { FieldValue } from './FieldValue.tsx';
import type { FieldValueProps } from './FieldValue.tsx';
import styles from './RecordFields.module.css';
import { inRows } from './rows.ts';
import { typedValue } from './showing.ts';
import type { Typed } from './useHidden.ts';

interface Props extends Omit<FieldValueProps, 'field'> {
  base: BaseDescription; table: TableDescription; shown: GridConfig['fields'];
  /** On a page: which stand beside each other. */ rows?: PageSource['rows']; /** By a condition, for this record. */ hidden: ReadonlySet<string>; onTyped: (typed: Typed | null) => void;
}
/** Every field that the person can read. Those that the view hides are folded away, and those that a condition hides aren't there at all. */
export function RecordFields({ base, table, shown, rows, hidden, onTyped, ...rest }: Props) {
  const { record } = rest;
  const arranging = useContext(ArrangingContext);
  /** Somebody is in it. */ const [held, setHeld] = useState<string | null>(null);
  const { unsaved } = useStore(unsettled);
  // A field doesn't vanish under somebody's hands, and not with something in it that is saved nowhere.
  const isThere = (id: string): boolean => !hidden.has(id) || held === id || unsaved.some(({ key }) => key === pendingKey(record.id, id));
  const readable = orderedFields(table, shown);
  const all = readable.filter(({ field }) => isThere(field.id));
  const folded = all.filter((one) => one.hidden);
  const onChange = (field: FieldDescription, { target }: FormEvent): void => {
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) onTyped({ recordId: record.id, fieldId: field.id, value: typedValue(field, base, target.value) });
  };
  const draw = (field: FieldDescription, beside = 1) => (
    <div key={field.id} data-beside={beside} onFocus={() => { setHeld(field.id); }} onChange={(event) => { onChange(field, event); }}
      onBlur={({ currentTarget, relatedTarget }) => { if (!currentTarget.contains(relatedTarget)) { setHeld(null); onTyped(null); } }}><FieldValue base={base} table={table} field={field} {...rest} /></div>
  );
  // Whoever builds sees the hidden ones too, or could neither move them nor change their conditions.
  if (arranging) return <arranging.Fields base={base} rows={inRows(readable.map(({ field }) => field), rows)} hidden={new Set([...hidden].filter((id) => !isThere(id)))} draw={draw} />;
  return (
    <div className={names(styles['fields'], rows && styles['rows'])}>
      {inRows(all.filter((one) => !one.hidden).map(({ field }) => field), rows).flatMap((row) => row.map((field) => draw(field, row.length)))}
      {folded.length > 0 && <details><summary>{tCount(folded.length, '{count} field hidden in this view', '{count} fields hidden in this view')}</summary>
        <div className={styles['fields']}>{folded.map(({ field }) => draw(field))}</div></details>}
    </div>
  );
}
