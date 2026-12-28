import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { RecordPicker } from '../../filter/Pickers.tsx';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { Setting } from '../../structure/settings/Setting.tsx';
import { findStep } from '../draft/tree.ts';
import type { StepId } from '../draft/tree.ts';
import { useEditing, useScope } from '../editing.ts';
import { stepName } from '../steps/placeNames.ts';
import { tableOfTrigger } from '../values/scope.ts';
import { changeText, changesOfTest, wouldTell } from './results.ts';
import type { TestRun } from './TestRun.ts';
import { agree, isNew } from './warned.ts';
import styles from './Testing.module.css';

/** The record of the last test, so that nobody has to look for it again. */
const last = new Map<string, Id<'record'>>();
/** Asks for the record, and says what a test really changes. */
export function TestDialog({ stepId, test, onClose }: { stepId: StepId | null; test: TestRun; onClose: () => void }) {
  const { base, draft, open, state: { view } } = useEditing();
  const { numbers } = useScope(null);
  const tableId = tableOfTrigger(draft.trigger);
  const table = base.tables.find(({ id }) => id === tableId);
  const place = `${view.id} ${tableId ?? ''}`;
  const [recordId, setRecordId] = useState<Id<'record'> | null>(last.get(place) ?? null);
  const step = stepId === null ? null : findStep(draft, stepId)?.step;
  const changes = changesOfTest(draft, stepId, base);
  const [isFirst] = useState(() => isNew(view.id, changes));
  const { busy, submit, error } = useSubmit(async () => {
    if (!await open.flush()) throw new Error(t('The last changes are not saved yet. Look at the message at the top, then test again.'));
    agree(view.id, changes);
    if (recordId) last.set(place, recordId);
    onClose();
    await test.start(stepId, recordId);
  });
  const named = [...Map.groupBy(changes, ({ table: name }) => name)];
  return (
    <Dialog title={step ? t('Test step {step}', { step: stepName(step, numbers) }) : t('Test the automation')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" icon="play" busy={busy}
        disabled={table !== undefined && recordId === null}>{changes.length > 0 ? t('Test with real data') : t('Test')}</Button></>}>
      {changes.length > 0 ? (
        <div className={isFirst ? styles['warning'] : styles['note']}>
          <p>{isFirst ? <strong>{t('This test changes real data.')}</strong> : t('This test changes real data:')}</p>
          <ul>{named.map(([name, all]) => <li key={name ?? ''}>{changeText(name, all)}</li>)}</ul>
        </div>
      ) : <p className={styles['note']}>{t('This only reads. Nothing is changed.')}</p>}
      {wouldTell(draft, stepId) && <p className={styles['note']}>{t('Nobody gets an email or a notification from a test.')}</p>}
      {table && <Setting plain label={t('Record of {table}', { table: table.name })}
        hint={t('The test runs as if this record had started the automation.')}><RecordPicker base={base} tableId={table.id} many={false} chosen={recordId ? [recordId] : []}
          onChange={([id]) => { setRecordId(id as Id<'record'> ?? null); }} /></Setting>}
      {step && <p className={styles['note']}>{test.hasEarlier
        ? t('Values from earlier steps are those of the last test. In a repeating group the first entry is taken.')
        : t('Earlier steps haven\'t run in a test yet. If this step uses their values, test the whole automation first.')}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
