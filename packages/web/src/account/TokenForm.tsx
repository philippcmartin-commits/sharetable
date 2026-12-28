import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { Id, TokenView } from '@sharetable/shared';
import { AiHint } from '../admin/AiHint.tsx';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Labelled, TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { useWorkspaces } from '../state/places.ts';
import { TokenBases } from './TokenBases.tsx';
import { NEW_TOKEN, bodyOf, draftOf, hasSwitches, problemOf } from './tokenDraft.ts';
import type { Expiry, TokenDraft } from './tokenDraft.ts';
import { CLOSED_BASE, withWriting } from './tokenRights.ts';
import styles from './TokenForm.module.css';

const EXPIRIES: readonly (readonly [Expiry, string])[] = [['30', t('In 30 days')], ['90', t('In 90 days')], ['365', t('In a year')], ['never', t('Never')]];
const DAY = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium' });

/** Makes a token, or changes `token`. `onDone` gets the secret of a new one. */
export function TokenForm({ token = null, onDone, onCancel }: { token?: TokenView | null; onDone: (secret: string | null) => void; onCancel: () => void }) {
  const { data } = useWorkspaces();
  const [draft, setDraft] = useState<TokenDraft>(() => (token ? draftOf(token) : NEW_TOKEN));
  const [problem, setProblem] = useState<string | null>(null);
  const change = (next: TokenDraft): void => { setDraft(next); setProblem(null); };
  const nameOf = (id: Id<'base'>): string => data?.flatMap(({ bases }) => bases).find((base) => base.id === id)?.name ?? CLOSED_BASE;
  const { busy, submit, error } = useSubmit(async () => {
    const missing = problemOf(draft, nameOf);
    setProblem(missing);
    if (missing) return;
    const body = bodyOf(draft, Date.now());
    if (token) {
      await call('updateToken', { params: { tokenId: token.id }, body: { ...body, ...(draft.expiry === 'never' ? { expiresAt: null } : {}) } });
      onDone(null);
    } else onDone((await call('createToken', { body })).secret);
  });
  const expiries = token
    ? [['asIs', token.expiresAt ? t('As it is: {when}', { when: DAY.format(new Date(token.expiresAt)) }) : t('As it is: never')] as const,
      ...EXPIRIES.filter(([value]) => value !== 'never' || token.expiresAt !== null)] : EXPIRIES;
  return (
    <form className={styles['form']} aria-label={token ? t('Change the token {name}', { name: token.name }) : t('New token')} onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <TextField label={t('Name')} hint={t('What uses this token, for example the script of a report or an AI.')} required autoFocus
        maxLength={80} autoComplete="off" value={draft.name} onChange={(name) => { change({ ...draft, name }); }} />
      <TokenBases token={token} draft={draft} workspaces={data ?? []} isLoaded={data !== null} onChange={change} />
      {hasSwitches(draft) && <Switches draft={draft} onChange={change} />}
      <Labelled label={t('Expiry')}>
        {(ids) => (
          <select {...ids} className={styles['select']} value={draft.expiry} onChange={(event) => { change({ ...draft, expiry: event.target.value as Expiry }); }}>
            {expiries.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        )}
      </Labelled>
      <p className={styles['note']}>
        {token ? t('What the token loses, it loses at once. For anything more you may be asked for your password. The secret stays the same.') : t('A token never has more rights than you. If you lose one, the token loses it too.')}
      </p>
      <FormError>{problem ?? error}</FormError>
      <div className={styles['actions']}>
        <Button onClick={onCancel}>{t('Cancel')}</Button>
        <Button look="main" type="submit" busy={busy}>{token ? t('Save changes') : t('Create token')}</Button>
      </div>
    </form>
  );
}

/** For bases with all tables. Single tables have their rights beside them. */
function Switches({ draft, onChange }: { draft: TokenDraft; onChange: (draft: TokenDraft) => void }) {
  const isMixed = [...draft.bases.values()].some((choice) => choice !== 'all');
  return (
    <fieldset className={styles['bases']}>
      <legend>{isMixed ? t('In bases with all tables') : t('What it may do')}</legend>
      <div className={styles['options']}>
        <label className={styles['check']}>
          <input type="checkbox" checked={draft.canWrite} aria-describedby="token-writes" onChange={(event) => { onChange({ ...draft, ...withWriting(draft, event.target.checked) }); }} />
          <span>{t('May change things')}</span>
        </label>
        <p id="token-writes" className={styles['note']}>{t('Otherwise the token can only read. For an AI that only answers questions this is enough.')}</p>
      </div>
      <div className={styles['options']}>
        <label className={styles['check']}>
          <input type="checkbox" checked={draft.canWriteScripts} disabled={!draft.canWrite} aria-describedby="token-scripts" onChange={(event) => { onChange({ ...draft, canWriteScripts: event.target.checked }); }} />
          <span>{t('May write scripts')}</span>
        </label>
        <p id="token-scripts" className={draft.canWriteScripts ? styles['warning'] : styles['note']}>
          {draft.canWrite ? '' : `${t('Only possible with “May change things”.')} `}{t('Whoever has such a token can read every secret that you may use, because a script can use them and send them anywhere.')}
        </p>
        {draft.canWriteScripts && <AiHint className={styles['note']} forScripts />}
      </div>
    </fieldset>
  );
}
