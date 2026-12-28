import { useMemo, useState } from 'react';
import { list, t, tCount } from '@sharetable/shared';
import type { ExtensionFiles } from '@sharetable/shared';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { Labelled } from '../../../parts/TextField.tsx';
import { readAnswer } from '../files/answer.ts';
import type { Answer } from '../files/answer.ts';
import { fileChanges, withFiles } from '../files/paths.ts';
import { FileChangesList } from './FileChangesList.tsx';
import styles from './Dialogs.module.css';

/** The answer of an AI, and what was found in it. Nothing is taken before the person has seen that. */
export function PastedAnswer({ text, answer, files, onText }: { text: string; answer: Answer; files: ExtensionFiles; onText: (text: string) => void }) {
  return (
    <>
      <Labelled label={t('The whole answer')} hint={t('Copy all of it, with the names of the files.')}>
        {(ids) => <textarea {...ids} className={styles['answer']} rows={8} spellCheck={false} value={text} onChange={({ target }) => { onText(target.value); }} />}
      </Labelled>
      {text.trim() !== '' && (
        <div role="status" className={styles['found']}>
          {answer.files.length === 0 ? <p>{t('No file was found in it. Before each block of code there has to be a line with the path of the file, such as App.tsx.')}</p>
            : <FileChangesList changes={fileChanges(files, withFiles(files, answer.files))}
            none={t('All files in it are the same as now.')} />}
          {answer.unnamed > 0 && <p className={styles['warn']}>{tCount(answer.unnamed,
            'One block of code is left out, because it doesn\'t say which file it is.', '{count} blocks of code are left out, because they don\'t say which files they are.')}</p>}
          {answer.cut.length > 0 && <p className={styles['warn']}>{t('In {files} the AI seems to have left something out, such as “the rest stays the same”. Ask it for the whole file.', { files: list(answer.cut) })}</p>}
        </div>
      )}
      <p className={styles['soft']}>{t('Read what an AI has written before you publish it.')}</p>
    </>
  );
}
export function AiAnswer({ files, onTake, onClose }: { files: ExtensionFiles; onTake: (files: ExtensionFiles) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const answer = useMemo(() => readAnswer(text), [text]);
  return (
    <Dialog size="l" title={t('Put in the answer of an AI')} onClose={onClose} onSubmit={() => { if (answer.files.length > 0) { onTake(answer.files); onClose(); } }}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" disabled={answer.files.length === 0}>{t('Put into the draft')}</Button></>}>
      <PastedAnswer text={text} answer={answer} files={files} onText={setText} />
    </Dialog>
  );
}
