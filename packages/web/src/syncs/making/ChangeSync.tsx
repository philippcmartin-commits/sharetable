import { useState } from 'react';
import { t } from '@toastable/shared';
import type { SyncPlace, SyncView } from '@toastable/shared';
import { call } from '../../api/call.ts';
import { FilterFormContext, useFilterForm } from '../../filter/filterForm.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { useSubmit } from '../../parts/useSubmit.ts';
import { readSource } from '../otherBase.ts';
import type { Source } from '../otherBase.ts';
import { changesFrom, draftOf, offeredFields, problemAt } from './draft.ts';
import type { SyncDraft } from './draft.ts';
import { FieldsChoice } from './FieldsChoice.tsx';
import { RecordsChoice } from './RecordsChoice.tsx';
import { WaysChoice } from './WaysChoice.tsx';
import styles from './Making.module.css';

interface Props { baseId: SyncPlace['baseId']; sync: SyncView; source: SyncPlace; copy: SyncPlace; onChanged: () => void; onClose: () => void }
/** Fields, records and ways of a sync that is there, all in one window. */
export default function ChangeSync(props: Props) {
  const { source, copy, onClose } = props;
  const loaded = useLoad(`source-${source.tableId}`, () => readSource(source, copy.baseId));
  if (loaded.data) return <Form {...props} from={loaded.data} />;
  return <Dialog title={t('Change the sync')} size="l" onClose={onClose}>{loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading what={t('Looking at the table')} />}</Dialog>;
}
function Form({ baseId, sync, from, onChanged, onClose }: Props & { from: Source }) {
  // As it was when the window opened. What differs from it is what this person changed.
  const [before] = useState(() => draftOf(sync));
  const [draft, setDraft] = useState(before);
  const [fields] = useState(() => offeredFields(from.table, from.offer, sync.fields));
  const [problem, setProblem] = useState<string | null>(null);
  const { form, isComplete } = useFilterForm();
  /** Its conditions were the only thing in the way. */ const goesOn = sync.reason === 'conditions';
  const { busy, submit, error } = useSubmit(async () => {
    if (!isComplete()) return;
    const found = (['fields', 'records', 'ways'] as const).map((step) => problemAt(step, draft, fields, from.table.primaryFieldId)).find((one) => one !== null) ?? null;
    setProblem(found);
    if (found) return;
    const params = { baseId, syncId: sync.id };
    const body = changesFrom(before, draft, fields);
    if (body) await call('changeSync', { params, body });
    if (goesOn) await call('resumeSync', { params });
    onChanged();
    onClose();
  });
  const change = (next: SyncDraft): void => { setProblem(null); setDraft(next); };
  return (
    <Dialog title={t('Change the sync')} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{goesOn ? t('Save and let it go on') : t('Save')}</Button></>}>
      <FieldsChoice table={from.table} fields={fields} zones={from.offer.zones} draft={draft} onChange={change} />
      <p>{t('A field that you take out stays in the copy with its values, as an ordinary one.')}</p>
      <FilterFormContext value={form}><RecordsChoice base={from.base} table={from.table} fields={fields} draft={draft} onChange={change} /></FilterFormContext>
      <WaysChoice fields={fields} missingFor={from.offer.missingFor} draft={draft} onChange={change} />
      <FormError>{problem ?? error}</FormError>
    </Dialog>
  );
}
