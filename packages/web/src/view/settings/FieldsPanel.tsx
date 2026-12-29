import { useState } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, TableDescription } from '@toastable/shared';
import { FIELD_ICONS } from '../../fields/fieldTypes.ts';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import { ShowIf, ShowIfButton, withShowIf } from '../../filter/ShowIf.tsx';
import { changedFields, movedFields, orderedFields } from '../../grid/columns.ts';
import type { GridConfig } from '../../grid/columns.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import styles from './Settings.module.css';

/** Which fields are shown, in which order, and in the window of a record under which conditions. */
export function FieldsPanel({ base, table, fields, onChange }: { base: BaseDescription; table: TableDescription; fields: GridConfig['fields']; onChange: (fields: GridConfig['fields']) => void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const all = orderedFields(table, fields).filter(({ field }) => field.id !== table.primaryFieldId);
  const shown = all.filter(({ field }) => field.name.toLowerCase().includes(text.trim().toLowerCase()));
  const setAll = (hidden: boolean): void => { onChange(changedFields(table, fields, all.map(({ field }) => field.id), { hidden })); };
  return (
    <div className={styles['fields']}>
      {all.length > 8 && <input className={styles['find']} aria-label={t('Find a field')} placeholder={t('Find a field')} value={text} onChange={({ target }) => { setText(target.value); }} />}
      <ul>
        {shown.map(({ field, hidden }) => {
          const at = all.findIndex((one) => one.field.id === field.id);
          const showIf = fields.find(({ fieldId }) => fieldId === field.id)?.showIf;
          return (
            <li key={field.id}><div>
              <label><input type="checkbox" checked={!hidden} onChange={() => { onChange(changedFields(table, fields, [field.id], {
                hidden: !hidden })); }} /><Icon name={FIELD_ICONS[field.type]} size={14} /><span>{field.name}</span></label>
              <IconButton icon="up" label={t('Move {name} up', { name: field.name })} disabled={at === 0} onClick={() => { onChange(movedFields(table, fields, field.id, all[at - 1]?.field.id ?? null)); }} />
              <IconButton icon="down" label={t('Move {name} down', { name: field.name })} disabled={at === all.length - 1} onClick={() => { onChange(movedFields(table, fields, field.id, all[at + 2]?.field.id ?? null)); }} />
              <ShowIfButton name={field.name} showIf={showIf} isOpen={open === field.id} onToggle={() => { setOpen(open === field.id ? null : field.id); }} /></div>
              {open === field.id && <ShowIf name={field.name} showIf={showIf}>
                <FilterEditor base={base} table={table} mayUseMe={false} filter={showIf ?? null} none={t('It is always shown.')} onChange={(next) => {
                  onChange(changedFields(table, fields, [field.id], {}).map((one) => (one.fieldId === field.id ? withShowIf(one, next) : one)));
                }} />
              </ShowIf>}
            </li>
          );
        })}
      </ul>
      <div className={styles['row']}><Button look="quiet" onClick={() => { setAll(false); }}>{t('Show all')}</Button><Button look="quiet" onClick={() => { setAll(true); }}>{t('Hide all')}</Button></div>
    </div>
  );
}
