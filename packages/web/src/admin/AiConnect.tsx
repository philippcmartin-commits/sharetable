import { t } from '@sharetable/shared';
import { Go } from '../shell/Go.tsx';
import { Button } from '../parts/Button.tsx';
import { Say } from '../parts/Say.tsx';
import { COPY_BY_HAND, copyText } from '../parts/copyText.ts';
import { say } from '../parts/Toasts.tsx';
import { TOKEN_PLACE, claudeCodeCommand, doorAddress, isOnlyThisComputer } from './aiTexts.ts';
import styles from './Ai.module.css';

/** Where a program connects and what it needs. */
export function AiConnect({ isOn }: { isOn: boolean }) {
  const address = doorAddress(location.origin);
  return (
    <section className={styles['group']} aria-label={t('How to connect')}>
      <h3>{t('How to connect')}</h3>
      {!isOn && <p className={styles['small']}>{t('Nobody can connect while the switch above is off. The address and the steps stand here once it is on.')}</p>}
      {isOn && (
        <>
          <ol className={styles['steps']}>
            <li>
              <Say text="Make a token in <account>your account</account>, only for the bases or tables this is about. Let it only read, unless the AI should change something."
                account={(words) => <Go to={{ page: 'account' }}>{words}</Go>} />
            </li>
            <li>{t('Enter this address in the program with the AI. It has to speak MCP over HTTP.')}
              <Copied text={address} button={t('Copy the address')} />
              {isOnlyThisComputer(location.hostname) && (
                <p className={styles['small']}>
                  <Say text="This address works on this computer only. Other devices need one from <network>Network</network>."
                    network={(words) => <Go to={{ page: 'admin', section: 'network' }}>{words}</Go>} />
                </p>
              )}
            </li>
            <li><Say text="Let it send the header {header}, with your token in place of {place}." header={<code>Authorization: Bearer {TOKEN_PLACE}</code>} place={TOKEN_PLACE} /></li>
          </ol>
          <p>{t('In Claude Code, for example, this command does steps 2 and 3. Put your token in before you run it:')}</p>
          <Copied text={claudeCodeCommand(address)} button={t('Copy the command')} />
        </>
      )}
    </section>
  );
}
function Copied({ text, button }: { text: string; button: string }) {
  const copy = (place: Element | null): void => { void copyText(text, place).then((done) => { say(done ? t('Copied.') : COPY_BY_HAND, { bad: !done }); }); };
  return <div className={styles['copied']}><code>{text}</code><Button icon="copy" onClick={(event) => { copy(event.currentTarget.previousElementSibling); }}>{button}</Button></div>;
}
