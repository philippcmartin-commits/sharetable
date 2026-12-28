import { t } from '@sharetable/shared';
import type { FormConfig, Id, TableDescription } from '@sharetable/shared';
import { FIELD_ICONS } from '../../fields/fieldTypes.ts';
import { Button } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { whyNotAsked } from './questions.ts';
import styles from './FormEditor.module.css';

/** The fields that aren't in the form: to add, or with the reason why they can't be asked. */
export function AddQuestions({ table, fields, onAdd }: { table: TableDescription; fields: FormConfig['fields']; onAdd: (ids: readonly Id<'field'>[]) => void }) {
  const left = table.fields.filter(({ id }) => !fields.some(({ fieldId }) => fieldId === id)).map((field) => ({ field, why: whyNotAsked(field) }));
  const free = left.filter(({ why }) => why === null);
  const others = left.filter(({ why }) => why !== null);
  if (left.length === 0) return <p className={styles['empty']}>{t('All fields of {table} are in the form.', { table: table.name })}</p>;
  return (
    <section className={styles['add']} aria-label={t('Fields that are not in the form')}>
      <header><h2>{t('Not in the form')}</h2>{free.length > 1 && <Button look="quiet" onClick={() => { onAdd(free.map(({ field }) => field.id)); }}>{t('Add all {count}', { count: free.length })}</Button>}</header>
      {free.length > 0 && <ul className={styles['free']}>{free.map(({ field }) => <li key={field.id}><Button icon="plus" aria-label={t('Add {name}',
        { name: field.name })} onClick={() => { onAdd([field.id]); }}>{field.name}</Button></li>)}</ul>}
      {others.length > 0 && (
        <>
          <h3>{t('Can\'t be asked')}</h3>
          <ul className={styles['others']}>{others.map(({ field, why }) => <li key={field.id}><Icon name={FIELD_ICONS[field.type]} size={14} /><span>{field.name}</span><small>{why}</small></li>)}</ul>
        </>
      )}
    </section>
  );
}
