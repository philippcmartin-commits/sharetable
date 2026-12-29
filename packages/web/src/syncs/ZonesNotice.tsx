import { useState } from 'react';
import { list, t } from '@toastable/shared';
import type { BaseDescription, SyncView } from '@toastable/shared';
import { call } from '../api/call.ts';
import { fieldIn } from '../fields/look.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { choicesFor, FIRST_PICKS } from './making/zonePicks.ts';
import { ZonesChoice } from './making/ZonesChoice.tsx';
import styles from './Syncs.module.css';

/** On the card of a sync that was made before anybody could say in which zone the copy shows its times, or whose bases came apart later. */
export function ZonesNotice({ base, sync: { id, direction, zones, missing }, onChanged }: { base: BaseDescription; sync: SyncView; onChanged: () => void }) {
  const [picks, setPicks] = useState(FIRST_PICKS);
  const fields = (zones?.fields ?? []).flatMap(({ sourceFieldId, fieldId }) => {
    const own = direction === 'in' ? fieldId ?? sourceFieldId : sourceFieldId ?? fieldId;
    return [{ id: sourceFieldId, name: (own && fieldIn(base, own)?.name) ?? t('A field that isn\'t open to you') }];
  });
  const able = fields.flatMap(({ id: field, name }) => (field ? [{ id: field, name }] : []));
  const { busy, submit, error } = useSubmit(async () => {
    await call('changeSync', { params: { baseId: base.id, syncId: id }, body: { zones: choicesFor(able.map((field) => field.id), picks, zones?.mayWrite === true) } });
    onChanged();
  });
  if (!zones) return null;
  const { source, copy, mayWrite } = zones;
  const canChoose = missing.length === 0 && source !== null && copy !== null && able.length === fields.length;
  return (
    <section className={styles['zones']} aria-label={t('Time zone')}>
      <p><strong>{t('Nobody has said yet in which time zone the copy shows these times: {fields}', { fields: list(fields.map(({ name }) => name)) })}</strong></p>
      <p>{t('Until then it shows them as the base of the source does.')}{!canChoose && ` ${t('Somebody who manages access in both bases can choose.')}`}</p>
      {canChoose && <>
        <ZonesChoice zones={{ source, copy }} fields={able} mayWrite={mayWrite} picks={picks} onChange={setPicks} />
        <div><Button look="main" busy={busy} onClick={submit}>{t('Save')}</Button></div>
        <FormError>{error}</FormError>
      </>}
    </section>
  );
}
