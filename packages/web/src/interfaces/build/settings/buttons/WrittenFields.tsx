import { t, takesDefault, takesMaker, takesNow } from '@toastable/shared';
import type { FieldDefault, FieldDescription, PageButton, TableDescription } from '@toastable/shared';
import { ValueChoice } from '../../../../forms/build/ValueChoice.tsx';
import { Button, IconButton } from '../../../../parts/Button.tsx';
import { Select } from '../../../../parts/Select.tsx';
import { Setting } from '../../../../structure/settings/Setting.tsx';
import { useBuilding } from '../../building.ts';
import styles from '../Settings.module.css';

type Written = NonNullable<PageButton['set']>[number];
type How = 'value' | 'now' | 'maker' | 'empty' | 'ticked';
const MOST = 20;
/** What somebody chooses first is most often a state, so those come first. */
const FIRST: readonly FieldDescription['type'][] = ['singleSelect', 'checkbox', 'date', 'dateTime', 'singleUser'];
const isFree = ({ type, access }: FieldDescription): boolean => takesDefault(type) && access === 'editable';
/** null: the table has no field that a button could write, or all of them are written. */
export function nextWritten({ fields }: Pick<TableDescription, 'fields'>, taken: readonly Written[]): Written | null {
  const left = fields.filter((field) => isFree(field) && !taken.some(({ fieldId }) => fieldId === field.id));
  const next = left.toSorted((a, b) => placeOf(a) - placeOf(b))[0];
  return next ? { fieldId: next.id, to: firstValue(next) } : null;
}
const placeOf = ({ type }: FieldDescription): number => { const at = FIRST.indexOf(type); return at < 0 ? FIRST.length : at; };
const firstValue = ({ type }: FieldDescription): FieldDefault => (type === 'checkbox' ? { is: 'value', value: true } : takesNow(type) ? { is: 'now' } : takesMaker(type) ? { is: 'maker' } : { is: 'value', value: null });

function waysOf({ type }: FieldDescription): readonly (readonly [How, string])[] {
  if (type === 'checkbox') return [['ticked', t('ticked')], ['empty', t('not ticked')]];
  if (takesNow(type)) return [['now', type === 'date' ? t('the day of the click') : t('the moment of the click')], ['value', t('always the same')], ['empty', t('empty')]];
  if (takesMaker(type)) return [['maker', t('whoever clicks')], ['value', t('always the same')], ['empty', t('empty')]];
  return [['value', t('this value')], ['empty', t('empty')]];
}
const howOf = ({ type }: FieldDescription, to: FieldDefault | null): How => (to === null ? 'empty' : type === 'checkbox' ? 'ticked' : to.is);
const begin = (how: How): FieldDefault | null => (how === 'empty' ? null : how === 'ticked' ? { is: 'value', value: true } : how === 'value' ? { is: 'value', value: null } : { is: how });

/** Which fields a click changes, and into what. */
export function WrittenFields({ table, set, onChange }: { table: TableDescription; set: readonly Written[]; onChange: (set: Written[], topic?: string) => void }) {
  const next = nextWritten(table, set);
  return (
    <div className={styles['box']} role="group" aria-label={t('What it changes')}>
      {set.map((one, index) => <Row key={one.fieldId} {...{ table, set, one }} onChange={(changed, topic) => { onChange(set.toSpliced(index, 1, changed), topic); }} onRemove={() => { onChange(set.toSpliced(index, 1)); }} />)}
      <div><Button look="quiet" icon="plus" disabled={!next || set.length >= MOST} onClick={() => { if (next) onChange([...set, next]); }}>{t('Another field')}</Button></div>
      <p className={styles['soft']}>{t('A click writes exactly this, also into a field that readers can\'t change on the page. Their role still has to allow changing records.')}</p>
    </div>
  );
}
function Row({ table, set, one: { fieldId, to }, onChange, onRemove }: { table: TableDescription; set: readonly Written[]; one: Written; onChange: (one: Written, topic?: string) => void; onRemove: () => void }) {
  const { base } = useBuilding();
  const field = table.fields.find(({ id }) => id === fieldId);
  const choices = table.fields.filter((other) => other.id === fieldId || (isFree(other) && !set.some((taken) => taken.fieldId === other.id))).map(({ id, name }): [string, string] => [id, name]);
  if (!field) choices.unshift([fieldId, t('a deleted field')]);
  const how = field && howOf(field, to);
  const choose = (id: string): void => { const other = table.fields.find((candidate) => candidate.id === id); if (other) onChange({ fieldId: other.id, to: firstValue(other) }); };
  return (
    <>
      <div className={styles['row']}>
        <div className={styles['name']}><Select<string> label={t('Field')} value={fieldId} options={choices} onChange={choose} /></div>
        <IconButton icon="trash" label={t('Don\'t change {name}', { name: field?.name ?? t('a deleted field') })} onClick={onRemove} />
      </div>
      {field && how && <Setting label={t('becomes')}><Select<How> label={t('{name} becomes', { name: field.name })} value={how} options={waysOf(field)} onChange={(next) => { onChange({ fieldId, to: begin(next) }); }} /></Setting>}
      {field && how === 'value' && <ValueChoice key={field.id} base={base} field={field} value={to?.is === 'value' ? to.value ?? undefined : undefined} 
        onChange={(value) => { onChange({ fieldId, to: { is: 'value', value: value ?? null } }, `written ${fieldId}` /* no text */); }} />}
    </>
  );
}
