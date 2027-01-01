import { useState } from 'react';
import { t } from '@toastable/shared';
import type { FieldDescription, Id } from '@toastable/shared';
import { Button } from '../../../parts/Button.tsx';
import { useDragOrder } from '../../../shell/useDragOrder.ts';
import type { OpenPart } from '../building.ts';
import { USED_FOR, stillUsing, withoutField } from '../draft/used.ts';
import { OpenOne } from '../record/OpenOne.tsx';
import { FieldRow } from './FieldRow.tsx';
import { Group } from './Group.tsx';
import { movedBefore } from './fieldList.ts';
import { fieldListOf } from './fieldSettings.ts';
import styles from './Fields.module.css';
import own from './Settings.module.css';

const FIND_FROM = 9;
/** Which fields are on the page, in which order, and which of them can be changed. `mayEdit`: false where nobody could write anything, such as behind a chart. */
export function FieldsGroup({ part, table, change, mayEdit, hint }: OpenPart & { mayEdit: boolean; hint: string }) {
  const [text, setText] = useState('');
  const { fields } = part.source;
  const { setFields, show, setListed, neededBy, usedBy, conditional } = fieldListOf({ part, table, change });
  const shown = fields.filter((one) => one.shown);
  const move = (id: Id<'field'>, before: Id<'field'> | null): void => { setFields((all) => movedBefore(all, id, before), t('the move of a field')); };
  const drag = useDragOrder(shown.map(({ fieldId }) => fieldId), move);
  if (!table) return null;
  const byId = new Map(table.fields.map((field) => [field.id, field]));
  const gone = fields.filter(({ fieldId }) => !byId.has(fieldId));
  const fits = ({ name }: FieldDescription): boolean => name.toLowerCase().includes(text.trim().toLowerCase());
  const others = table.fields.filter(({ id }) => !shown.some(({ fieldId }) => fieldId === id));
  const rowOf = (field: FieldDescription, at: number | null) => (
    <FieldRow field={field} listed={fields.find(({ fieldId }) => fieldId === field.id)} neededBy={neededBy(field.id)} usedBy={usedBy(field.id)} mayEdit={mayEdit} conditional={conditional(field.id)}
      onShown={(isShown) => { show([field.id], isShown); }} onListed={(changes, topic) => { setListed(field.id, changes, topic); }}
      onUp={at !== null && at > 0 ? () => { move(field.id, shown[at - 1]?.fieldId ?? null); } : null} onDown={at !== null && at < shown.length - 1 ? () => { move(field.id,
        shown[at + 2]?.fieldId ?? null); } : null} />
  );
  return (
    <Group id="fields" title={t('Fields')} brief={mayEdit ? t('{shown} shown, {editable} can be changed', { shown: shown.length, editable: shown.filter(({ editable }) => editable).length }) : t('{shown} shown', { shown: shown.length })}>
      <p className={own['soft']}>{hint}</p>
      <div className={own['row']}><OpenOne /></div>
      {part.source.rows && <div className={own['box']}>
        <p>{t('In an open record the fields stand as you put them there. The order here is for lists and cards.')}</p>
        <Button onClick={() => { change(({ source: { rows: _rows, ...source } }) => ({ source }), t('the places of the fields')); }}>{t('Use this order there too')}</Button>
      </div>}
      {gone.map(({ fieldId }) => {
        const use = stillUsing(part, fieldId);
        return (
          <div key={fieldId} className={styles['gone']}>
            <p>{t('A field that was deleted, or that you can\'t see.')}{' '}{use === USED_FOR.conditions
              ? t('The conditions still use it: take it out there, because without it there can be more records.') : use && t('It is still used for {what}: choose something else there.', { what: use })}</p>
            {!use && <Button onClick={() => { change((now) => withoutField(now, fieldId), t('taking out a deleted field')); }}>{t('Take it out')}</Button>}
          </div>
        );
      })}
      {table.fields.length >= FIND_FROM && <input className={styles['find']} aria-label={t('Find a field')} placeholder={t('Find a field')} value={text} onChange={({ target }) => { setText(target.value); }} />}
      <ol className={styles['list']} aria-label={t('Fields on the page')}>
        {shown.map(({ fieldId }, at) => { const field = byId.get(fieldId); return field && fits(field) && <li key={fieldId} {...drag(fieldId, text === '')}>{rowOf(field, at)}</li>; })}
      </ol>
      {others.some(fits) && (
        <div className={styles['others']}>
          <h4>{t('Not on the page')}</h4>
          <ul className={styles['list']} aria-label={t('Fields that are not on the page')}>{others.filter(fits).map((field) => <li key={field.id}>{rowOf(field, null)}</li>)}</ul>
        </div>
      )}
      <div className={styles['all']}>
        <Button look="quiet" disabled={others.length === 0} onClick={() => { show(others.map(({ id }) => id), true); }}>{t('Show all')}</Button>
        <Button look="quiet" disabled={shown.length === 0} onClick={() => { show(shown.map(({ fieldId }) => fieldId), false); }}>{t('Hide all')}</Button>
      </div>
    </Group>
  );
}
