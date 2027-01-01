import { useEffect, useRef } from 'react';
import { t } from '@toastable/shared';
import type { FieldDescription } from '@toastable/shared';
import { FIELD_ICONS, FIELD_NAMES, isWritable } from '../../../fields/fieldTypes.ts';
import { Button } from '../../../parts/Button.tsx';
import { Icon } from '../../../parts/Icon.tsx';
import { useBuilding, usePart } from '../building.ts';
import type { OpenPart } from '../building.ts';
import type { ChosenField } from '../record/chosen.ts';
import { usePlacing } from '../record/usePlacing.ts';
import { OfferedRecords, ShownOnlyIf } from './FieldConditions.tsx';
import { fieldListOf } from './fieldSettings.ts';
import styles from './Settings.module.css';

/** The settings of the one field that is chosen in an open record: the same as in the list of all fields, without the others around it. */
export function FieldSettings({ chosen }: { chosen: ChosenField }) {
  const open = usePart();
  const field = open?.table?.fields.find(({ id }) => id === chosen.fieldId);
  return open && field ? <OneField key={field.id} open={open} field={field} chosen={chosen} /> : <p className={styles['alone']}>{t('This field was deleted, or you can\'t see it.')}</p>;
}
function OneField({ open, field, chosen }: { open: OpenPart; field: FieldDescription; chosen: ChosenField }) {
  const { item } = useBuilding();
  const conditions = useRef<HTMLDivElement>(null);
  const { neededBy, conditional, setListed, mayEdit } = fieldListOf(open);
  const { remove } = usePlacing(item, [], () => field.name);
  // Whoever asked for the conditions goes on there with the keyboard, also when asking once more.
  useEffect(() => {
    if (chosen.isAbout !== 'conditions') return;
    conditions.current?.scrollIntoView({ block: 'nearest' });
    // no text
    conditions.current?.querySelector<HTMLElement>('button, select, input')?.focus({ preventScroll: true });
  }, [chosen]);
  const listed = open.part.source.fields.find(({ fieldId }) => fieldId === field.id);
  if (!listed) return null;
  const table = conditional(field.id);
  const needed = neededBy(field.id);
  const onListed: Parameters<typeof ShownOnlyIf>[0]['onListed'] = (changes, topic) => { setListed(field.id, changes, topic); };
  const isPrimary = open.table?.primaryFieldId === field.id;
  return (
    <div className={styles['alone']}>
      <p className={styles['kind']}><Icon name={FIELD_ICONS[field.type]} size={14} />{FIELD_NAMES[field.type]}</p>
      {mayEdit && (isWritable(field) || listed.editable
        ? <label className={styles['check']}><input type="checkbox" checked={listed.editable} onChange={({ target }) => { onListed({ editable: target.checked }); }} /><span>{t('Can be changed')}</span></label>
        : <p className={styles['soft']}>{t('Nobody can change it here.')}</p>)}
      {listed.editable && <p className={styles['soft']}>{t('Everybody who may edit in this interface can change it.')}</p>}
      <OfferedRecords field={field} listed={listed} onListed={onListed} />
      {table ? <div ref={conditions}><ShownOnlyIf field={field} listed={listed} table={table} onListed={onListed} /></div>
        : <p className={styles['soft']}>{isPrimary ? t('It names the record, so it is always shown.') : t('Conditions can\'t decide here whether it is shown.')}</p>}
      <div className={styles['row']}><Button icon="trash" disabled={needed !== undefined} onClick={() => { remove(field.id); }}>{t('Take off the page')}</Button></div>
      {needed && <p className={styles['soft']}>{t('It has to be shown, because it is needed for {what}.', { what: needed })}</p>}
    </div>
  );
}
