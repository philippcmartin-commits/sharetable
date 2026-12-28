import { useState } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';

const MOST = 10;
/** How many runs of this automation may go on side by side. It counts at once, without publishing. */
export function ParallelDialog({ now, onSave, onClose }: { now: number; onSave: (runs: number) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(String(now));
  const runs = Number(text);
  const { busy, submit, error } = useSubmit(async () => { await onSave(runs); onClose(); });
  return (
    <Dialog title={t('Runs at the same time')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!Number.isInteger(runs) || runs < 1 || runs > MOST}>{t('Save')}</Button></>}>
      <TextField label={t('At most')} type="number" min={1} max={MOST} value={text} onChange={setText}
        hint={t('With 1, each run waits for the one before it. More is faster, but the runs can overtake each other.')} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
