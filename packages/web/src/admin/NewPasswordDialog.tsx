import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { UserView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { ByMail } from './ByMail.tsx';
import type { MadeLink } from './LinkDialog.tsx';

const when = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'medium' });
/** The secret stands behind the "#", so no server and no log gets it. */
export async function newPasswordLink({ id, email }: Pick<UserView, 'id' | 'email'>, byMail: boolean): Promise<MadeLink> {
  const { secret, expiresAt } = await call('createResetLink', { params: { userId: id }, body: { byMail } });
  return { title: t('New password link'), to: `${location.origin}/reset#${secret}`, until: when.format(new Date(expiresAt)), mailedTo: byMail ? email : null };
}
/** Only where links can be mailed. Otherwise the link is made at once. */
export function NewPasswordDialog({ user, onClose, onMade }: { user: UserView; onClose: () => void; onMade: (link: MadeLink) => void }) {
  const [byMail, setByMail] = useState(true);
  const { busy, submit, error } = useSubmit(async () => { onMade(await newPasswordLink(user, byMail)); });
  return (
    <Dialog title={t('New password for {name}', { name: user.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{t('Make the link')}</Button></>}>
      <p>{t('Until the link is used, the password stays as it is. Links made before stop working.')}</p>
      <ByMail on={byMail} onChange={setByMail} hint={t('To {email}. Whoever can read this mailbox can set the password. You see the link too.', { email: user.email })} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
