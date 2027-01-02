import { useState } from 'react';
import type { ReactNode } from 'react';
import { list, t } from '@toastable/shared';
import type { BaseDescription, Id, InterfaceSummary, PeopleAnswer, RoleSummary, SharingAnswer } from '@toastable/shared';
import { grantPrincipalFromOption, grantPrincipalOptions, concernedBy, roleOptions } from '../../access/principals.ts';
import { ByMail } from '../../admin/ByMail.tsx';
import { ClosedNote } from '../../admin/ClosedNote.tsx';
import { madeFrom } from '../../admin/Invites.tsx';
import { LinkDialog } from '../../admin/LinkDialog.tsx';
import { SetUpNow } from '../../admin/SetUpNow.tsx';
import { losesText } from '../../admin/signOutText.ts';
import { call } from '../../api/call.ts';
import { FilterFormContext, useFilterForm } from '../../filter/filterForm.ts';
import { Button } from '../../parts/Button.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { Select } from '../../parts/Select.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { say } from '../../parts/Toasts.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { interfacePlace, pathOf } from '../../state/place.ts';
import { letPageGo } from '../../state/leaving.ts';
import { Check, Setting } from '../../structure/settings/Setting.tsx';
import { ClientLimits } from './ClientLimits.tsx';
import { EMPTY, NEW, gapOf, planOf, shareBody } from './draft.ts';
import type { Draft, Gap } from './draft.ts';
import { keepDraft, takeDraft } from './kept.ts';
import { hasPublished, roleWords } from './roles.ts';
import { usePlan } from './usePlan.ts';
import styles from './Share.module.css';

const GAPS: Readonly<Record<Gap, string>> = {
  who: t('Say who it is for: a person from the list, or a whole email address.'), name: t('Write the name of the person.'),
  group: t('Give the group of this client a name.'), choice: t('Say for each table what this client sees.'),
  condition: t('A table still has no condition. Add one, or choose something else for it.'), stillOpen: t('One of the tables would be open although it looks limited. It says so there.'),
};
interface Props { inside: InterfaceSummary; base: BaseDescription; sharing: SharingAnswer; people: PeopleAnswer; roles: RoleSummary[]; onChanged: () => void; onBeside: (window: ReactNode) => void }

/** Gives the interface to somebody: a colleague or a client, with an account or without one. */
export function Give({ inside, base, sharing, people, roles, onChanged, onBeside }: Props) {
  const { inviting } = sharing;
  const nobody: Draft = { ...EMPTY, who: inviting ? NEW : '' };
  const [draft, setDraft] = useState<Draft>(() => (inviting && takeDraft(inside.id)) || nobody);
  const [gap, setGap] = useState<Gap | null>(null);
  const { form, isComplete } = useFilterForm();
  const { answer, error: planError, isCurrent } = usePlan(base.id, inside.id, draft.isClient ? planOf(draft, t('A new group')) : null);
  const change = (next: Partial<Draft>): void => { setDraft((before) => ({ ...before, ...next })); setGap(null); };
  const chosen = draft.who === NEW ? null : grantPrincipalFromOption(draft.who);
  const params = { baseId: base.id, interfaceId: inside.id };

  const { busy, submit, error } = useSubmit(async () => {
    const missing = gapOf(draft, answer?.tables ?? null);
    if (draft.isClient && !isComplete()) return;
    setGap(missing);
    if (missing) return;
    if (chosen?.type === 'group') await call('grantInBase', { params, body: { principal: chosen, scope: { level: 'interface', id: inside.id }, role: draft.role } }).then(() => { say(t('They have it now.')); });
    else {
      const body = shareBody(draft, answer?.tables ?? null, inviting?.canMail === true);
      if (!body) return;
      const { invite } = await call('shareInterface', { params, body });
      if (!invite) say(t('They have it now.'));
      else if ('email' in body.to) onBeside(<LinkDialog {...madeFrom(invite, body.to.email, body.byMail === true)} onClose={() => { onBeside(null); }} />);
    }
    setDraft(nobody);
    onChanged();
  });
  // Everything is loaded anew, because nothing that the own rights brought onto the screen may stay under those of the client.
  const look = useSubmit(async () => {
    if (draft.isClient && !isComplete()) return;
    await call('previewSharing', { params, body: planOf(draft, t('A new group')) });
    keepDraft(inside.id, draft);
    letPageGo();
    location.assign(pathOf(interfacePlace(base.id, { interfaceId: inside.id, pageId: inside.pages.find(({ building }) => building?.isPublished !== false)?.id ?? null })));
  });

  const isWaiting = draft.isClient && !isCurrent;
  return (
    <section className={styles['part']}>
      <h3>{t('Share with somebody')}</h3>
      {inviting?.canJoin === false && <ClosedNote />}
      <div className={styles['give']}>
        <Setting label={t('Who')}><Select<string> label={t('Who')} value={draft.who} onChange={(who) => { change({ who, ...(who.startsWith('group:') ? { isClient: false } : {}) }); }}
          options={[...(inviting ? [[NEW, t('Somebody by email')] as const] : [['', t('Choose a user or a group')] as const]), ...grantPrincipalOptions(people)]} /></Setting>
        {draft.who === NEW && <TextField label={t('Email')} type="email" autoComplete="off" value={draft.email} onChange={(email) => { change({ email }); }} />}
        <Setting label={t('Role')}><Select<Draft['role']> label={t('Role')} value={draft.role}
          options={roleOptions(roles.filter(({ id }) => id !== 'none')) as [Draft['role'], string][]} onChange={(role) => { change({ role }); }} /></Setting>
      </div>
      <p className={styles['note']}>{roleWords(roles.find(({ id }) => id === draft.role))} {t('It counts only for this interface: they don\'t see the tables, and never more than its pages show.')}</p>
      {!inviting && <p className={styles['note']}>{sharing.mayInvite.length > 0 ? t('To invite somebody new by email, or to set up a client, ask one of those who manage people: {names}.', { names: list(sharing.mayInvite) })
        : t('Only somebody who manages people can invite somebody new or set up a client. At the moment nobody does.')}</p>}
      {draft.who === NEW && <SetUpNow name={draft.name} onChange={(name) => { change({ name }); }} />}
      {draft.who === NEW && inviting?.canMail && <ByMail on={draft.byMail} onChange={(byMail) => { change({ byMail }); }} hint={t('In your language, with a line in the others. You see the link too.')} />}
      {inviting && chosen?.type !== 'group' && (
        <Check checked={draft.isClient} onChange={(isClient) => { change({ isClient }); }} hint={t('For clients and others from outside, when several of them use the same pages.')}>{t('They see only what is theirs')}</Check>
      )}
      {!draft.isClient && <p className={styles['note']}>{t('Without this they see all records that the pages show, as far as no rule of the base limits them.')}</p>}
      {draft.isClient && <FilterFormContext value={form}>
        <ClientLimits draft={draft} answer={answer} groups={people.groups} sharing={sharing} base={base} isCurrent={isCurrent} onChange={(next) => { change(next); }} />
      </FilterFormContext>}
      {chosen && <p className={styles['note']}>{losesText([concernedBy(chosen, people)])}</p>}
      <FormError>{gap ? GAPS[gap] : error ?? look.error ?? planError}</FormError>
      <div className={styles['buttons']}>
        <Button icon="eye" busy={look.busy} disabled={isWaiting || !hasPublished(inside)} onClick={look.submit}>{t('Look at it as they will')}</Button>
        <Button look="main" busy={busy} disabled={isWaiting} onClick={submit}>{draft.who !== NEW ? t('Give the role') : draft.name === null ? t('Invite them') : t('Set up the account')}</Button>
      </div>
    </section>
  );
}
