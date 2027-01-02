import { useState } from 'react';
import type { ReactNode } from 'react';
import { locale, t } from '@toastable/shared';
import type { GroupView, Id, InviteView, NewInvite, RoleSummary } from '@toastable/shared';
import { roleName } from '../access/principals.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Sure } from '../parts/Sure.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { ByMail, mailedText } from './ByMail.tsx';
import { ClosedNote } from './ClosedNote.tsx';
import type { MadeLink } from './LinkDialog.tsx';
import { SetUpNow } from './SetUpNow.tsx';
import styles from './Users.module.css';

const when = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'medium' });

export const madeFrom = ({ secret, expiresAt, joinLink }: NewInvite, email: string, byMail: boolean): MadeLink =>
  ({ title: t('Invite for {email}', { email }), to: joinLink ?? `${location.origin}/invite#${secret}`, isOnlyHere: joinLink === null, until: when.format(new Date(expiresAt)), mailedTo: byMail ? email : null });

/**
 * The invites nobody has used yet. `canMail`: links can be sent from here. `onMade`: an invite has a new link. In the window of an interface (`roles`) each says
 * the role there, and elsewhere to which interface it is. `onBeside`: for a question over a window that this stands in.
 */
export function Invites({ invites, groups, roles, canMail, onChanged, onMade, onBeside }: {
  invites: readonly InviteView[]; groups: readonly Pick<GroupView, 'id' | 'name'>[]; roles?: readonly RoleSummary[]; canMail: boolean; onBeside?: (window: ReactNode) => void; onChanged: () => void; onMade: (link: MadeLink) => void;
}) {
  const [withdrawing, setWithdrawing] = useState<InviteView | null>(null);
  const [sending, setSending] = useState<Id<'invite'> | null>(null);
  const sendAgain = ({ id, email }: InviteView): void => {
    setSending(id);
    tell(call('sendInviteAgain', { params: { inviteId: id } }).then((link) => { onMade(madeFrom(link, email, true)); }).finally(() => { setSending(null); }));
  };
  const groupsOf = (invite: InviteView): string =>
    invite.groupIds.map((id) => groups.find((group) => group.id === id)?.name ?? '').filter(Boolean).join(', ');
  const interfaceOf = ({ interface: to }: InviteView): string | null => (!to ? null : roles ? to.role && t('Role: {role}', { role: roleName(roles, to.role) })
    : to.name === null ? t('To an interface that you can’t open') : t('To the interface {name}', { name: to.name }));
  const withdraw = (invite: InviteView): void => { if (onBeside) onBeside(<Withdraw invite={invite} onChanged={onChanged} onClose={() => { onBeside(null); }} />); else setWithdrawing(invite); };
  return (
    <section className={styles['invites']} aria-label={t('Open invites')}>
      <h2>{t('Open invites')}</h2>
      {invites.length === 0 && <p className={styles['small']}>{t('Nobody has an open invite.')}</p>}
      <ul>
        {invites.map((invite) => (
          <li key={invite.id}>
            <div>
              <strong>{invite.account ? t('{name}, {email}', { name: invite.account.name, email: invite.email }) : invite.email}</strong>
              <span className={styles['small']}>
                {[t('Works until {when}', { when: when.format(new Date(invite.expiresAt)) }), interfaceOf(invite), groupsOf(invite) && t('Groups: {names}', { names: groupsOf(invite) })].filter(Boolean).join(' · ')}
              </span>
              {invite.mail && <span className={styles['small']}>{mailedText(invite.mail)}</span>}
            </div>
            <div>
              {canMail && (
                <Button look="quiet" icon="mail" busy={sending === invite.id} disabled={sending !== null} aria-label={t('Send the invite for {email} again, with a new link', { email: invite.email })}
                  onClick={() => { sendAgain(invite); }}>{invite.mail ? t('Send again') : t('Send by email')}</Button>
              )}
              <Button look="quiet" icon="trash" aria-label={t('Withdraw the invite for {email}', { email: invite.email })} onClick={() => { withdraw(invite); }}>{t('Withdraw')}</Button>
            </div>
          </li>
        ))}
      </ul>
      {withdrawing && <Withdraw invite={withdrawing} onChanged={onChanged} onClose={() => { setWithdrawing(null); }} />}
    </section>
  );
}
const Withdraw = ({ invite: { id, email, account }, onChanged, onClose }: { invite: InviteView; onChanged: () => void; onClose: () => void }) => (
  <Sure title={t('Withdraw the invite for {email}?', { email })} button={t('Withdraw')}
    text={account ? t('The link stops working. The account stays: “New password link” in the list of users lets them in later.')
      : t('The link stops working. To invite them later, make a new link.')}
    onYes={() => call('removeInvite', { params: { inviteId: id } }).then(() => {
      onChanged();
      say(t('The invite for {email} is withdrawn.', { email }));
    })} onClose={onClose} />
);

/** `canJoin`: people can come from another computer. `onMade`: the invite is there. This dialog has done its work then, and the link shows instead of it. */
export function InviteDialog({ groups, canMail, canJoin, onClose, onMade }: { groups: GroupView[]; canMail: boolean; canJoin: boolean; onClose: () => void; onMade: (link: MadeLink) => void }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState<string | null>(null);
  const [byMail, setByMail] = useState(canMail);
  const [chosen, setChosen] = useState<ReadonlySet<Id<'group'>>>(new Set());
  const { busy, submit, error } = useSubmit(async () => {
    onMade(madeFrom(await call('inviteUser', { body: { email, ...(name === null ? {} : { name }), groupIds: [...chosen], byMail } }), email.trim(), byMail));
  });
  const toggle = (id: Id<'group'>, on: boolean): void => {
    setChosen((before) => { const next = new Set(before); if (on) next.add(id); else next.delete(id); return next; });
  };
  return (
    <Dialog title={t('Invite someone')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!email.includes('@') || name?.trim() === ''}>{t('Make the link')}</Button></>}>
      {!canJoin && <ClosedNote />}
      <TextField label={t('Email')} type="email" required autoFocus autoComplete="off" value={email} onChange={setEmail}
        {...(canMail ? {} : { hint: t('They get a link. Nothing is sent by mail.') })} />
      <SetUpNow name={name} onChange={setName} />
      {canMail && <ByMail on={byMail} onChange={setByMail} hint={t('In your language, with a line in the others. You see the link too.')} />}
      {groups.length > 0 && (
        <fieldset className={styles['choices']}>
          <legend>{t('Groups')}</legend>
          {groups.map((group) => (
            <label key={group.id}>
              <input type="checkbox" checked={chosen.has(group.id)} onChange={(event) => { toggle(group.id, event.target.checked); }} />
              {group.name}
            </label>
          ))}
        </fieldset>
      )}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
