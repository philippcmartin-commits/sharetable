import { useMemo, useState } from 'react';
import type { ExtensionDraft, ExtensionFiles, Id, SavedExtension } from '@toastable/shared';
import { EXTENSION_LIMITS, t } from '@toastable/shared';
import { call } from '../../../api/call.ts';
import kinds from '../../../interfaces/build/new/New.module.css';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { Labelled, TextField } from '../../../parts/TextField.tsx';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { nameIn, readAnswer } from '../files/answer.ts';
import { withFiles } from '../files/paths.ts';
import { EXAMPLE_FILES } from '../files/startFiles.ts';
import { PastedAnswer } from './AiAnswer.tsx';
import styles from './Dialogs.module.css';

type Kind = 'empty' | keyof typeof EXAMPLE_FILES | 'file' | 'answer';
const KINDS: readonly (readonly [Kind, string, string])[] = [
  ['empty', t('Empty'), t('One file with a greeting, for something of your own.')], ['due', t('Example: Due soon'), t('Tasks of the next days, to tick off and to add.')],
  ['cards', t('Example: Cards by state'), t('A column for each state, and cards that move.')], ['numbers', t('Example: Numbers by group'), t('Adds up a number for each group, with bars.')],
  ['client', t('Example: Client dashboard'), t('Progress, files, things to approve and a form for wishes, for people from outside.')],
  ['file', t('From a file'), t('An extension that was saved in Toastable.')], ['answer', t('What an AI wrote'), t('Paste its answer with all files.')],
];
/** Only what a file has to have so that the server can judge the rest. */
async function savedIn(file: File): Promise<{ name: string; description: string; files: ExtensionFiles }> {
  const wrong = new Error(t('This file is no extension that was saved in Toastable.'));
  if (file.size > EXTENSION_LIMITS.bytes * 3) throw wrong;
  let said: Partial<SavedExtension> | null;
  try { said = JSON.parse(await file.text()) as typeof said; } catch { throw wrong; }
  if ((said?.format !== 'toastable-extension' && said?.format !== 'sharetable-extension') || !said.name || !Array.isArray(said.files)) throw wrong;
  return { name: said.name, description: said.description ?? '', files: said.files };
}
/** Always a draft: nobody can use it before somebody publishes it. */
export function NewExtension({ workspaceId, onMade, onClose }: { workspaceId: Id<'workspace'>; onMade: (made: ExtensionDraft) => void; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>('empty');
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const answer = useMemo(() => readAnswer(text), [text]);
  const example = kind in EXAMPLE_FILES ? EXAMPLE_FILES[kind as keyof typeof EXAMPLE_FILES] : null;
  const suggested = (example && nameIn(example)) ?? (kind === 'answer' ? nameIn(answer.files) : null) ?? '';
  const isReady = kind === 'file' ? file !== null : kind === 'answer' ? answer.files.length > 0 : kind !== 'empty' || name.trim() !== '';
  const { busy, submit, error } = useSubmit(async () => {
    if (!isReady) return;
    const params = { workspaceId };
    const add = (body: { name: string; description: string; files: ExtensionFiles }): Promise<ExtensionDraft> => call('addExtensionFile', { params, body: { ...body, format: 'toastable-extension', version: 1 } });
    if (kind === 'file' && file) { const saved = await savedIn(file); onMade(await add({ ...saved, name: name.trim() || saved.name })); return; }
    const wanted = name.trim() || suggested || t('New extension');
    if (example) { onMade(await add({ name: wanted, description: '', files: example })); return; }
    const made = await call('createExtension', { params, body: { name: wanted } });
    if (kind !== 'answer') { onMade(made); return; }
    // On top of the one that works, so that an answer without extension.json is no reason to begin again.
    onMade(await call('updateExtension', { params: { ...params, extensionId: made.id }, body: { files: withFiles(made.files, answer.files), ifRevision: made.revision } }));
  });
  return (
    <Dialog size="l" title={t('New extension')} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!isReady}>{t('Create')}</Button></>}>
      <fieldset className={kinds['kinds']}>
        <legend>{t('How do you want to begin?')}</legend>
        {KINDS.map(([one, label, about]) => (
          <label key={one} data-chosen={one === kind || undefined}><input type="radio" name="kind" value={one} checked={one === kind} onChange={() => { setKind(one); }} /><span><strong>{label}</strong><small>{about}</small></span></label>
        ))}
      </fieldset>
      {kind === 'file' && <Labelled label={t('File')} hint={t('Only take files from people you trust. It comes as a draft, so you can read it first.')}>
        {(ids) => <input {...ids} type="file" accept=".json,application/json" onChange={({ target }) => { setFile(target.files?.[0] ?? null); }} />}
      </Labelled>}
      {kind === 'answer' && <PastedAnswer text={text} answer={answer} files={[]} onText={setText} />}
      <TextField label={t('Name')} value={name} maxLength={255} autoComplete="off" placeholder={kind === 'file' ? t('As in the file') : suggested} onChange={setName} />
      {kind === 'file' && <p className={styles['soft']}>{t('If you leave the name empty, it is taken from the file.')}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
