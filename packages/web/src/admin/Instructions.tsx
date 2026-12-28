import { useState } from 'react';
import { t } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Labelled } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { INSTRUCTIONS_MOST, countText } from './aiTexts.ts';
import styles from './Instructions.module.css';

/** `revision`: what the server compares, so that nobody writes over a text they haven't seen. */
interface Written { text: string; revision: string }
interface Props { now: Written; /** Asks for the newest text. */ load: () => Promise<Written>; save: (text: string, ifRevision: string) => Promise<void> }

/** What every AI is told, by the organisation or about a base: to be read, and a window to change it. */
export function Instructions(props: Props) {
  const [isOpen, setOpen] = useState(false);
  const { text } = props.now;
  return (
    <>
      {text === '' ? <p className={styles['none']}>{t('There are none yet.')}</p> : <p className={styles['written']}>{text}</p>}
      <div><Button icon="pencil" onClick={() => { setOpen(true); }}>{text === '' ? t('Write instructions') : t('Change the instructions')}</Button></div>
      {isOpen && <Change {...props} onClose={() => { setOpen(false); }} />}
    </>
  );
}

function Change({ now, load, save, onClose }: Props & { onClose: () => void }) {
  const [text, setText] = useState(now.text);
  const [seen, setSeen] = useState(now);
  const [isTold, setTold] = useState(false);
  const { busy, submit, error } = useSubmit(async () => {
    if (text.length > INSTRUCTIONS_MOST) return;
    if (text === seen.text && !isTold) { onClose(); return; }
    try { await save(text, seen.revision); } catch (failed) {
      if (!(failed instanceof ApiError) || failed.code !== 'conflict') throw failed;
      setSeen(await load());
      setTold(true);
      return;
    }
    say(t('Instructions saved.'));
    onClose();
  });
  const isTooLong = text.length > INSTRUCTIONS_MOST;
  return (
    <Dialog title={t('Instructions for every AI')} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={isTooLong}>{isTold ? t('Replace it with mine') : t('Save')}</Button></>}>
      {isTold && (
        <div role="alert" className={styles['other']}>
          <p>{t('Somebody else changed the instructions in the meantime. Nothing of yours is saved yet. This is what stands there now:')}</p>
          <p className={styles['written']}>{seen.text || t('Nothing. They were emptied.')}</p>
        </div>
      )}
      <Labelled label={isTold ? t('Your text') : t('Instructions')} hint={countText(text.length)} error={isTooLong ? t('Too long: {length}.', { length: countText(text.length) }) : null}>
        {(ids) => <textarea {...ids} className={styles['text']} rows={8} value={text} onChange={({ target }) => { setText(target.value); }} />}
      </Labelled>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
