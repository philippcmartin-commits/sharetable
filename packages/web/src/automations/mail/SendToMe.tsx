import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { say, tell } from '../../parts/Toasts.tsx';

/** A test sends nothing. This sends its email to whoever clicks, and to nobody else. */
export function SendToMe({ baseId, runId, path }: { baseId: Id<'base'>; runId: Id<'run'>; path: string }) {
  const [busy, setBusy] = useState(false);
  const send = (): void => {
    setBusy(true);
    tell(call('mailToMe', { params: { baseId, runId }, body: { path } }).then(() => { say(t('It is on its way to the address of your account.'), { topic: 'mail' }); }).finally(() => { setBusy(false); }));
  };
  return <div><Button icon="mail" busy={busy} onClick={send}>{t('Send to me')}</Button></div>;
}
