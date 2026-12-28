import type { KeyboardEvent } from 'react';
import { t } from '@sharetable/shared';
import type { FieldDescription, FilterGroup, Id } from '@sharetable/shared';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import { Select } from '../../parts/Select.tsx';
import { firstTarget, linkedTable } from '../field/fieldDraft.ts';
import type { Around } from '../field/fieldDraft.ts';
import { Setting } from './Setting.tsx';
import styles from './Settings.module.css';

type FieldId = Id<'field'>;
interface Linked { linkFieldId: FieldId | null; targetFieldId?: FieldId | null; filter: FilterGroup | null }
const choices = (fields: readonly FieldDescription[], chosen: FieldId | null): [FieldId | '', string][] => [
  ...(fields.some(({ id }) => id === chosen) ? [] : [['', t('Choose a field')] as [FieldId | '', string]]), ...fields.map(({ id, name }): [FieldId, string] => [id, name]),
];
/** What a lookup, a rollup and a count have in common: over which link, which field there, and which of the linked records. */
export function LinkedSettings<O extends Linked>({ base, table, options, onChange }: Around & { options: O; onChange: (options: O) => void }) {
  const links = table.fields.filter(({ type }) => type === 'link');
  const linked = linkedTable(base, table, options.linkFieldId);
  if (links.length === 0) return <p className={styles['notice']}>{t('This needs a link to another table. Add a field of the type "Link to records" first.')}</p>;
  const usable = linked?.fields.filter(({ type }) => type !== 'button') ?? [];
  // Enter would send the whole dialog while a condition is still being written.
  const onKeyDown = (event: KeyboardEvent): void => { if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault(); };
  return (
    <>
      <Setting label={t('Linked by')}>
        <Select label={t('Linked by')} value={linked ? options.linkFieldId ?? '' : ''} options={choices(links, linked ? options.linkFieldId : null)} onChange={(id) => {
          if (id !== '') onChange({ ...options, linkFieldId: id, filter: null, ...(options.targetFieldId === undefined ? {}
            : { targetFieldId: 'formula' in options ? null : firstTarget(base, table, id) }) });
        }} />
      </Setting>
      {linked && options.targetFieldId !== undefined && (
        <Setting label={t('Field in {table}', { table: linked.name })}>
          <Select label={t('Field in {table}', { table: linked.name })} value={options.targetFieldId ?? ''} options={choices(usable, options.targetFieldId)}
            onChange={(id) => { if (id !== '') onChange({ ...options, targetFieldId: id }); }} />
        </Setting>
      )}
      {linked && (
        <section className={styles['filter']} aria-label={t('Which of the linked records')} onKeyDown={onKeyDown}>
          <h3>{t('Which of the linked records')}</h3>
          <FilterEditor key={options.linkFieldId} base={base} table={linked} mayUseMe={false} filter={options.filter} onChange={(filter) => { onChange({ ...options, filter }); }} />
        </section>
      )}
    </>
  );
}
