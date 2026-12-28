import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { messageOf } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { Labelled, TextField } from '../../parts/TextField.tsx';
import { say } from '../../parts/Toasts.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { SharingChoice } from './SharingChoice.tsx';
import { ONLY_MAKER, sharingOf } from './sharingWords.ts';
import { hasSeveralLines, secretNameProblem, secretValueProblem } from './secretWords.ts';
import styles from './Secrets.module.css';

interface Props { baseId: Id<'base'>; /** A new one, or this one gets another value. */ secret: { id: Id<'secret'>; name: string } | null; taken: readonly string[]; onSaved: (name: string) => void; onClose: () => void }
/** The value is only ever in the field itself, never in the state of the page, and the field is emptied as soon as it is sent. */
export function SecretDialog({ baseId, secret, taken, onSaved, onClose }: Props) {
  const [name, setName] = useState(secret?.name ?? '');
  const [sharing, setSharing] = useState(ONLY_MAKER);
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [lostLines, setLostLines] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  /** The browser takes line breaks out of what is pasted, without a word. */ const pastedLines = useRef(false);
  const nameProblem = secret ? null : secretNameProblem(name, taken);
  const sharedWith = sharingOf(sharing);
  const { busy, submit, error } = useSubmit(async () => {
    const input = field.current;
    if (!input) return;
    const wrong = secretValueProblem(input.value);
    flushSync(() => { setTried(true); setProblem(wrong); });
    if (nameProblem || wrong || !sharedWith) { input.form?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); return; }
    const sending = secret ? call('replaceSecret', { params: { baseId, secretId: secret.id }, body: { value: input.value } }) : call('createSecret', { params: { baseId }, body: { name, value: input.value, sharing: sharedWith } });
    input.value = '';
    try { await sending; } catch (failed) { input.focus(); throw new Error(`${messageOf(failed)} The value was not kept here, so enter it again.`, { cause: failed }); }
    onSaved(name);
    onClose();
    say(t('"{name}" is saved. Nobody can see its value any more, only replace it.', { name }));
  });
  return (
    <Dialog title={secret ? t('New value for "{name}"', { name: secret.name }) : t('New secret')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{t('Save')}</Button></>}>
      {!secret && <TextField label={t('Name')} value={name} autoComplete="off" spellCheck={false} placeholder={t('API_KEY')} hint={t('A script asks for it with this name, written exactly like this.')}
        error={tried || name !== '' ? nameProblem : null} onChange={setName} />}
      <Labelled label={t('Value')} error={problem} hint={lostLines ? t('The line breaks were left out, because a secret is one line. If they matter, write them as \\n and let the script turn them back.')
        : t('Once it is saved, nobody can see it again. Keep it somewhere else too if you need it.')}>
        {(ids) => <input {...ids} ref={field} type="password" className={styles['value']} autoComplete="off" spellCheck={false} data-1p-ignore="" data-lpignore="true" data-bwignore=""
          onInput={() => { setProblem(null); setLostLines(pastedLines.current); pastedLines.current = false; }}
          onPaste={(event) => { pastedLines.current = hasSeveralLines(event.clipboardData.getData('text/plain')); }} />}
      </Labelled>
      {!secret && <SharingChoice baseId={baseId} maker={null} value={sharing} onChange={setSharing} mayTurnTo={() => true} among={null} before={null} error={tried && !sharedWith ? t('Choose at least one person or group.') : null} />}
      {secret && <p className={styles['note']}>{t('Scripts take the new value from their next start on.')}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
