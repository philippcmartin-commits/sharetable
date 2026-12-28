import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id, SecretSummary } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { say } from '../../parts/Toasts.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { signedInAs } from '../../state/session.ts';
import { Check } from '../../structure/settings/Setting.tsx';
import { SharingChoice } from './SharingChoice.tsx';
import { formOf, goesOnText, mayTurnTo, sharingOf } from './sharingWords.ts';
import styles from './Secrets.module.css';

/** With whom a secret is shared, and what becomes of the automations that use it. */
export function ShareDialog({ baseId, secret, onSaved, onClose }: { baseId: Id<'base'>; secret: SecretSummary; onSaved: () => void; onClose: () => void }) {
  const [form, setForm] = useState(() => formOf(secret));
  const [stops, setStops] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const couldBeFewer = form.kind !== 'everybody' && secret.uses > 0 && secret.sharedWith !== 'maker';
  const { busy, submit, error } = useSubmit(async () => {
    const sharing = sharingOf(form);
    if (!sharing) { setProblem(t('Choose at least one person or group.')); return; }
    const params = { baseId, secretId: secret.id };
    await call('shareSecret', { params, body: sharing });
    // From here on the list has something new, also if the rest fails.
    onSaved();
    if (couldBeFewer && stops) { await call('stopSecret', { params, body: { automationId: null } }); onSaved(); }
    onClose();
    say(t('It is saved who may use "{name}".', { name: secret.name }));
  });
  return (
    <Dialog title={t('Who may use "{name}"', { name: secret.name })} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{t('Save')}</Button></>}>
      <SharingChoice baseId={baseId} maker={secret.createdBy?.id === signedInAs()?.user.id ? null : secret.createdBy?.name ?? t('whoever made it, whose account is gone')} value={form} error={problem}
        onChange={(next) => { setProblem(null); setForm(next); }} mayTurnTo={(kind) => mayTurnTo(secret, kind)} before={secret.chosen}
        among={secret.mayChange === 'narrow' && secret.sharedWith === 'chosen' ? secret.chosen : null} />
      {couldBeFewer && (
        <div className={styles['warning']}>
          <p>{goesOnText(secret)}</p>
          <Check checked={stops} onChange={setStops} hint={t('Their scripts then fail until somebody who may use the secret allows it again.')}>{t('Stop its use where whoever allowed it can\'t use it any more')}</Check>
        </div>
      )}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
