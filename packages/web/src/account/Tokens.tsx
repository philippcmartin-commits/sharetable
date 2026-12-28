import { useRef, useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { TokenView } from '@sharetable/shared';
import { callsText, programText } from '../admin/aiTexts.ts';
import { AiHint } from '../admin/AiHint.tsx';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { COPY_BY_HAND, copyText } from '../parts/copyText.ts';
import { Failed, Loading } from '../parts/Loading.tsx';
import { TextField } from '../parts/TextField.tsx';
import { Say } from '../parts/Say.tsx';
import { Sure } from '../parts/Sure.tsx';
import { say } from '../parts/Toasts.tsx';
import { When } from '../parts/When.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useWorkspaces } from '../state/places.ts';
import { TokenForm } from './TokenForm.tsx';
import { reachLines } from './tokenRights.ts';
import styles from './Tokens.module.css';

const WHEN = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' });

export function Tokens() {
  const loaded = useLoad('ownTokens', () => call('listTokens').then((answer) => answer.tokens));
  const { data: workspaces } = useWorkspaces();
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const baseNames = new Map<string, string>();
  for (const workspace of workspaces ?? []) {
    for (const base of workspace.bases) baseNames.set(base.id, base.name);
  }
  return (
    <section className={styles['section']} aria-labelledby="tokens-title">
      <header className={styles['head']}>
        <h2 id="tokens-title">{t('API tokens')}</h2>
        {!creating && <Button icon="plus" onClick={() => { setCreating(true); }}>{t('New token')}</Button>}
      </header>
      <p className={styles['note']}>{t('A token lets a script or a program with an AI use the bases or tables you choose, with at most the rights you have there.')}</p>
      <AiHint className={styles['note']} />
      {creating && (
        <TokenForm
          onDone={(value) => { setCreating(false); setSecret(value); loaded.reload(); }}
          onCancel={() => { setCreating(false); }} />
      )}
      {loaded.state === 'loading' && <Loading what={t('Loading tokens')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.state === 'ready' && (loaded.data.length === 0
        ? <p className={styles['note']}>{t('No API tokens yet.')}</p>
        : (
          <ul className={styles['list']}>
            {loaded.data.map((token) => (
              <Token key={token.id} token={token} baseNames={baseNames} onChanged={loaded.reload} />
            ))}
          </ul>
        ))}
      {secret !== null && <SecretDialog secret={secret} onClose={() => { setSecret(null); }} />}
    </section>
  );
}
function Token({ token, baseNames, onChanged }: {
  token: TokenView; baseNames: ReadonlyMap<string, string>; onChanged: () => void;
}) {
  const [isAsking, setAsking] = useState(false);
  const [isChanging, setChanging] = useState(false);
  if (isChanging) return <li><TokenForm token={token} onDone={() => { setChanging(false); onChanged(); say(t('The token {name} is changed.', { name: token.name })); }} onCancel={() => { setChanging(false); }} /></li>;
  return (
    <li className={styles['item']}>
      <div className={styles['what']}>
        <p className={styles['name']}>{token.name}</p>
        {reachLines({ ...token, bases: token.baseIds.map((id) => baseNames.get(id) ?? null) }).map((line) => <p key={line} className={styles['meta']}>{line}</p>)}
        <p className={styles['meta']}>
          {token.expiresAt ? t('Expires: {when}', { when: WHEN.format(new Date(token.expiresAt)) }) : t('Expires: never')}
          {' · '}
          {token.lastUsedAt ? t('Last used: {when}', { when: WHEN.format(new Date(token.lastUsedAt)) }) : t('Last used: never')}
        </p>
        {token.ai && <p className={styles['meta']}><Say text="Used by an AI {when}" when={<When at={token.ai.lastAt} />} /> · {programText(token.ai.program)} · {callsText(token.ai.calls)}</p>}
      </div>
      <div className={styles['buttons']}>
        <Button onClick={() => { setChanging(true); }} aria-label={t('Change {name}', { name: token.name })}>{t('Change')}</Button>
        <Button onClick={() => { setAsking(true); }} aria-label={t('Remove {name}', { name: token.name })}>{t('Remove')}</Button>
      </div>
      {isAsking && (
        <Sure title={t('Remove the token {name}?', { name: token.name })} text={t("Every script and every AI that uses it stops working at once. This can't be undone.")}
          onYes={() => call('removeToken', { params: { tokenId: token.id } }).then(() => {
            onChanged();
            say(t('The token {name} is removed.', { name: token.name }));
          })} onClose={() => { setAsking(false); }} />
      )}
    </li>
  );
}
function SecretDialog({ secret, onClose }: { secret: string; onClose: () => void }) {
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const place = useRef<HTMLDivElement>(null);
  const copy = (): void => {
    void copyText(secret, place.current?.querySelector('input')).then((isDone) => { setMessage(isDone ? { text: t('Token copied.'), bad: false } : { text: COPY_BY_HAND, bad: true }); });
  };
  return (
    <Dialog title={t('Copy your API token')} onClose={onClose}
      actions={<><Button icon="copy" onClick={copy}>{t('Copy')}</Button><Button look="main" onClick={onClose}>{t('Close')}</Button></>}>
      <p>{t('This secret is not shown again. Copy it before you close this window.')}</p>
      <div ref={place}>
        <TextField label={t('Secret')} readOnly value={secret} onChange={() => {}} autoComplete="off" autoFocus
          onFocus={(event) => { event.target.select(); }} />
      </div>
      {message && (
        <p role={message.bad ? 'alert' : 'status'} className={message.bad ? styles['bad'] : styles['note']}>
          {message.text}
        </p>
      )}
    </Dialog>
  );
}
