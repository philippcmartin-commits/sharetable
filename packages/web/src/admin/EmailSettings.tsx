import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { MailEncryption, MailServer, TestMailAnswer } from '@sharetable/shared';
import { FormError } from '../parts/FormError.tsx';
import { messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Select } from '../parts/Select.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { formOf, hasChanges, mailInput, passwordNeeded, portAfterEncryption } from './EmailForm.ts';
import type { MailForm } from './EmailForm.ts';
import { mailProblemText } from './EmailProblems.ts';
import { Sure } from '../parts/Sure.tsx';
import styles from './EmailSettings.module.css';

const ENCRYPTIONS: readonly (readonly [MailEncryption, string])[] = [
  ['tls', 'TLS'],
  ['startTls', 'STARTTLS'],
  ['none', t('None (only for this computer)')],
];

const EXAMPLE = 'https://tables.example.com'; // no text

/** The mail server form, saving, a test mail and turning emails off. */
export function EmailSettings({ server: first, onLogged }: { server: MailServer | null; onLogged: () => void }) {
  const [server, setServer] = useState(first);
  const [form, setForm] = useState<MailForm>(() => formOf(first));
  const [test, setTest] = useState<TestMailAnswer | null>(null);
  const [testing, setTesting] = useState(false);
  const [askingOff, setAskingOff] = useState(false);
  const changed = hasChanges(form, server);
  const needsPasswordNow = passwordNeeded(form, server);
  const passwordMissing = needsPasswordNow && form.password === '';
  const edit = (patch: Partial<MailForm>): void => {
    setForm((before) => ({ ...before, ...patch }));
    setTest(null);
  };
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (passwordMissing) return;
    const answer = await call('setMailServer', { body: mailInput(form) });
    setServer(answer.server);
    setForm(formOf(answer.server));
    setTest(null);
    say(t('Mail server saved.'));
  });
  const changeEncryption = (encryption: MailEncryption): void => {
    setForm((before) => ({
      ...before,
      encryption,
      port: portAfterEncryption(before.encryption, encryption, before.port),
    }));
    setTest(null);
  };
  const changeSignIn = (signIn: boolean): void => {
    setForm((before) => ({ ...before, signIn, password: signIn ? before.password : '' }));
    setTest(null);
  };
  const runTest = (): void => {
    if (testing) return;
    setTesting(true);
    setTest(null);
    call('sendTestMail').then((answer) => {
      setTest(answer);
      onLogged();
    }, (failed: unknown) => {
      say(messageOf(failed), { bad: true });
    }).finally(() => { setTesting(false); });
  };
  const turnOff = async (): Promise<void> => {
    await call('removeMailServer');
    setServer(null);
    setForm(formOf(null));
    setTest(null);
    say(t('Emails are turned off.'));
    onLogged();
  };
  const hostError = errorAt('host');
  const portError = errorAt('port');
  const encryptionError = errorAt('encryption');
  const userError = errorAt('user');
  const passwordError = errorAt('password');
  const addressError = errorAt('address');
  const nameError = errorAt('name');
  const appAddressError = errorAt('appAddress');
  const allowTextError = errorAt('allowText');
  const passwordMissingText = server?.hasPassword === true
    ? t('Enter the password again because the server settings changed.')
    : t('Enter the password for this mail server.');
  const passwordFieldError = passwordError ?? (passwordMissing ? passwordMissingText : null);
  const passwordHint = server?.hasPassword === true && !needsPasswordNow ? t('Stored. Leave it empty to keep it.') : undefined;
  const testText = test === null ? '' : test.sent
    ? t('A test was sent to your own address.')
    : test.problem === null ? t('The test could not be sent. Try again.') : mailProblemText(test.problem, test.code);
  return (
    <div className={styles['block']}>
      {server === null && (
        <p>{t('Nobody gets emails until a mail server is entered, because ShareTable has none of its own.')}</p>
      )}
      <form className={styles['form']} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <h3>{t('Mail server')}</h3>
        <div className={styles['fields']}>
          <TextField label={t('Host')} value={form.host} onChange={(host) => { edit({ host }); }} required autoComplete="off"
            hint={t('Name or address of the mail server, for example smtp.example.com.')} error={hostError} />
          <div className={styles['row']}>
            <TextField label={t('Port')} type="number" min={1} max={65535} value={form.port} onChange={(port) => { edit({ port }); }}
              required autoComplete="off" error={portError} />
            <div className={styles['field']}>
              <span className={styles['label']}>{t('Encryption')}</span>
              <Select<MailEncryption> label={t('Encryption')} value={form.encryption} options={ENCRYPTIONS} onChange={changeEncryption} />
              {encryptionError && <p className={styles['error']}>{encryptionError}</p>}
            </div>
          </div>
          <div className={styles['group']}>
            <label className={styles['check']}>
              <input type="checkbox" checked={form.signIn} onChange={(event) => { changeSignIn(event.target.checked); }} />
              <span>{t('The server wants a sign-in')}</span>
            </label>
            {form.signIn && (
              <>
                <TextField label={t('User name')} value={form.user} onChange={(user) => { edit({ user }); }} required
                  autoComplete="off" error={userError} />
                <TextField label={t('Password')} type="password" value={form.password} onChange={(password) => { edit({ password }); }}
                  required autoComplete="new-password" hint={passwordHint} error={passwordFieldError} />
              </>
            )}
          </div>
          <div className={styles['row']}>
            <TextField label={t('Sender address')} type="email" value={form.senderAddress} onChange={(senderAddress) => { edit({ senderAddress }); }}
              required autoComplete="off" error={addressError} />
            <TextField label={t('Sender name')} value={form.senderName} onChange={(senderName) => { edit({ senderName }); }}
              autoComplete="off" error={nameError} />
          </div>
          <TextField label={t('Address of the app for links')} type="url" value={form.appAddress} onChange={(appAddress) => { edit({ appAddress }); }}
            autoComplete="off" placeholder={EXAMPLE} hint={t('Needed for invites and new passwords by email, with https. Empty: other mails lead to the address of this server')} error={appAddressError} />
          <div className={styles['group']}>
            <label className={styles['check']}>
              <input type="checkbox" checked={form.allowText} onChange={(event) => { edit({ allowText: event.target.checked }); }} />
              <span>{t('Emails may contain the text of comments and of messages from automations')}</span>
            </label>
            <p className={styles['hint']}>{t('Rights end at a mailbox. Anyone who can read the mailbox can read the text.')}</p>
            {allowTextError && <p className={styles['error']}>{allowTextError}</p>}
          </div>
        </div>
        <FormError>{error}</FormError>
        <div className={styles['actions']}>
          <Button look="main" type="submit" busy={busy} disabled={!changed || passwordMissing || testing}>{t('Save')}</Button>
          <Button onClick={runTest} busy={testing} disabled={server === null || changed || busy}>{t('Send a test')}</Button>
          {server !== null && (
            <Button look="danger" onClick={() => { setAskingOff(true); }} disabled={busy || testing}>{t('Turn emails off')}</Button>
          )}
        </div>
        <p role="status" className={test?.sent === false ? styles['bad'] : styles['status']}>{testText}</p>
      </form>
      {askingOff && (
        <Sure title={t('Turn emails off?')} button={t('Turn emails off')}
          text={t('No emails will be sent until a mail server is entered again. The server and its password are forgotten.')}
          onYes={turnOff} onClose={() => { setAskingOff(false); }} />
      )}
    </div>
  );
}
