import { useMemo, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { ExtensionFiles } from '@sharetable/shared';
import { Button } from '../../../parts/Button.tsx';
import { COPY_BY_HAND, copyText } from '../../../parts/copyText.ts';
import { Dialog } from '../../../parts/Dialog.tsx';
import { Labelled } from '../../../parts/TextField.tsx';
import { say } from '../../../parts/Toasts.tsx';
import { textForAi } from '../files/aiText.ts';
import styles from './Dialogs.module.css';

/** Everything that an AI needs, to copy. ShareTable itself sends nothing anywhere. */
export function AiQuestion({ files, onClose }: { files: ExtensionFiles; onClose: () => void }) {
  const [wish, setWish] = useState('');
  const text = useMemo(() => textForAi(files, wish), [files, wish]);
  const place = useRef<HTMLPreElement>(null);
  const copy = async (): Promise<void> => { if (await copyText(text, place.current)) { say(t('Copied. Paste it into a chat with an AI, and put its answer in here afterwards.')); onClose(); } else say(COPY_BY_HAND, { bad: true }); };
  return (
    <Dialog size="l" title={t('Ask an AI')} onClose={onClose} onSubmit={() => { void copy(); }} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" icon="copy">{t('Copy everything')}</Button></>}>
      <Labelled label={t('What should the extension do, or what should be different?')}>
        {(ids) => <textarea {...ids} className={styles['wish']} rows={4} value={wish} onChange={({ target }) => { setWish(target.value); }} />}
      </Labelled>
      <p>{t('Your wish, the guide, the types and the files of this extension are copied. No records are among it, and no names of your tables and fields unless you have written them into the files.')}
        {' '}{t('ShareTable sends it nowhere: you paste it where you like.')}</p>
      <details><summary>{t('See what is copied')}</summary><pre ref={place} tabIndex={0} aria-label={t('What is copied')} className={styles['text']}>{text}</pre></details>
    </Dialog>
  );
}
