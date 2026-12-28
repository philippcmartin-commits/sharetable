import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, SecretSummary } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { Sure } from '../../parts/Sure.tsx';
import { say } from '../../parts/Toasts.tsx';
import { may } from '../../structure/rights.ts';
import { SecretDialog } from './SecretDialog.tsx';
import { SecretRow } from './SecretRow.tsx';
import type { Asking } from './SecretRow.tsx';
import { ShareDialog } from './ShareDialog.tsx';
import { allowText, deleteText, stopText } from './secretWords.ts';
import { useSecrets } from './useSecrets.ts';
import styles from './Secrets.module.css';

/** The secrets of a base that this person may use or look after: who made them, who may use them, what uses them. A new one, a new value, share, delete. */
export function SecretsDialog({ base, onClose }: { base: BaseDescription; onClose: () => void }) {
  const loaded = useSecrets(base.id);
  const [asking, setAsking] = useState<Asking | { kind: 'new' } | null>(null);
  const close = (): void => { setAsking(null); };
  const { data } = loaded;
  const newest = (secret: SecretSummary): SecretSummary => data?.find(({ id }) => id === secret.id) ?? secret;
  // Beside each other and not inside: a browser doesn't tell the page when a form within a form is sent, and would load it anew.
  return (
    <>
      <Dialog title={t('Secrets for scripts')} size="l" onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}>
        <p className={styles['note']}>
          {t('Passwords and keys that scripts of this base need for other programs. Whoever makes one decides who else may use it. A script only gets those that its step names, and nobody can see a value here.')}
        </p>
        {may(base, 'access.manage') && <p className={styles['note']}>{t('You manage the access to this base, so you see the secrets of others too. You can share them with fewer people, replace or delete them, but not use them.')}</p>}
        {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
        {loaded.state === 'loading' && <Loading what={t('Loading the secrets')} />}
        {data?.length === 0 && <p>{may(base, 'access.manage') ? t('There are no secrets yet.') : t('There are no secrets yet that you may use.')}</p>}
        {data && data.length > 0 && <ul className={styles['list']} aria-label={t('Secrets')}>{data.map((secret) => <SecretRow key={secret.id} base={base} secret={secret} onAsk={setAsking} />)}</ul>}
        {data && may(base, 'script.edit') && <div><Button icon="plus" onClick={() => { setAsking({ kind: 'new' }); }}>{t('New secret')}</Button></div>}
      </Dialog>
      {(asking?.kind === 'new' || asking?.kind === 'replace') && <SecretDialog baseId={base.id} secret={asking.kind === 'new' ? null : asking.secret} taken={(data ?? []).map(({ name }) => name)}
        onSaved={loaded.reload} onClose={close} />}
      {asking?.kind === 'share' && <ShareDialog baseId={base.id} secret={newest(asking.secret)} onSaved={loaded.reload} onClose={close} />}
      {asking && asking.kind !== 'new' && asking.kind !== 'replace' && asking.kind !== 'share' && <AskFirst base={base} asking={{ ...asking, secret: newest(asking.secret) }} onDone={loaded.reload} onClose={close} />}
    </>
  );
}
function AskFirst({ base, asking: { kind, secret, uses = [] }, onDone, onClose }: { base: BaseDescription; asking: Asking; onDone: () => void; onClose: () => void }) {
  const { name } = secret;
  const params = { baseId: base.id, secretId: secret.id };
  const done = (text: string) => (): void => { onDone(); say(text); };
  if (kind === 'delete') return <Sure title={t('Delete "{name}"?', { name })} button={t('Delete')} text={deleteText(secret)} onClose={onClose} onYes={() => call('removeSecret',
    { params }).then(done(t('"{name}" is deleted.', { name })))} />;
  if (kind === 'allow') {
    return <Sure look="main" title={t('Allow the use of "{name}"?', { name })} button={t('Allow')} text={allowText(uses)} onClose={onClose}
      onYes={() => call('allowSecret', { params, body: { automations: uses.map(({ id, revision }) => ({ id, revision })) } }).then(done(t('"{name}" can be used there now.', { name })))} />;
  }
  const [use] = uses;
  if (!use) return null;
  return <Sure title={t('Stop the use of "{name}"?', { name })} button={t('Stop its use')} text={stopText(use)} onClose={onClose}
    onYes={() => call('stopSecret', { params, body: { automationId: use.id } }).then(done(t('"{automation}" doesn\'t get "{name}" any more.', { automation: use.name, name })))} />;
}
