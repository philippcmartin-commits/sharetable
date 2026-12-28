import { t } from '@sharetable/shared';
import type { BaseDescription, SecretSummary, SecretUse } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Say } from '../../parts/Say.tsx';
import { When } from '../../parts/When.tsx';
import { signedInAs } from '../../state/session.ts';
import { may } from '../../structure/rights.ts';
import { usedText } from './secretWords.ts';
import { mayShare, sharedText, oddText } from './sharingWords.ts';
import styles from './Secrets.module.css';

export interface Asking { kind: 'replace' | 'delete' | 'share' | 'allow' | 'stop'; secret: SecretSummary; /** For the last two. */ uses?: readonly SecretUse[] }
/** One secret in the list: whose it is, who may use it, and what is wrong where it is used. */
export function SecretRow({ base, secret, onAsk }: { base: BaseDescription; secret: SecretSummary; onAsk: (asking: Asking) => void }) {
  const { name, mayUse, mayChange, createdBy, setBy, usedBy } = secret;
  const mayAllow = mayUse && may(base, 'automation.edit');
  const waiting = usedBy.filter(({ allowed }) => allowed === 'none');
  const odd = usedBy.flatMap((use) => { const text = oddText(use); return text === null ? [] : [{ use, text }]; });
  const gone = t('somebody whose account is gone');
  const shared = sharedText(secret, signedInAs()?.user.id);
  return (
    <li>
      <div>
        <strong className={styles['name']}>{name}</strong>
        <p className={styles['note']}>{mayUse ? shared : t('{shared}, not you', { shared })}</p>
        <p className={styles['note']}><Say text="Made by {maker}. Set by {setter}, {when}" maker={createdBy?.name ?? gone} setter={setBy?.name ?? gone} when={<When at={secret.setAt} />} /></p>
        <p className={styles['note']}>{usedText(secret)}</p>
      </div>
      {mayChange && (
        <span className={styles['buttons']}>
          {mayShare(secret) && <Button icon="people" aria-label={t('Who may use {name}', { name })} onClick={() => { onAsk({ kind: 'share', secret }); }}>{t('Share')}</Button>}
          <Button aria-label={t('New value for {name}', { name })} onClick={() => { onAsk({ kind: 'replace', secret }); }}>{t('New value')}</Button>
          <Button look="quiet" icon="trash" aria-label={t('Delete {name}', { name })} onClick={() => { onAsk({ kind: 'delete', secret }); }}>{t('Delete')}</Button>
        </span>
      )}
      {odd.length > 0 && (
        <ul className={styles['odd']} aria-label={t('What is wrong with {name}', { name })}>
          {odd.map(({ use, text }) => (
            <li key={use.id}><p>{text}</p>
              {use.allowed === 'none' ? mayAllow && <Button aria-label={t('Allow "{automation}" to use {name}', { automation: use.name, name })} onClick={() => { onAsk({ kind: 'allow', secret, uses: [use] }); }}>{t('Allow')}</Button>
                : !use.isStillShared && mayChange && <Button aria-label={t('Stop the use of {name} in "{automation}"',
                  { name, automation: use.name })} onClick={() => { onAsk({ kind: 'stop', secret, uses: [use] }); }}>{t('Stop its use')}</Button>}</li>
          ))}
          {mayAllow && waiting.length > 1 && <li><Button aria-label={t('Allow all {number} to use {name}',
            { number: waiting.length, name })} onClick={() => { onAsk({ kind: 'allow', secret, uses: waiting }); }}>{t('Allow all {number}', { number: waiting.length })}</Button></li>}
        </ul>
      )}
    </li>
  );
}
