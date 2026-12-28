import { useRef, useState } from 'react';
import type { CodeProblem, ExtensionFiles } from '@sharetable/shared';
import { EXTENSION_LIMITS, MANIFEST_FILE, t } from '@sharetable/shared';
import { names } from '../../../look/names.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { Icon } from '../../../parts/Icon.tsx';
import { MenuButton } from '../../../parts/Menu.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { say } from '../../../parts/Toasts.tsx';
import { inOrder, pathProblem, withFiles } from '../files/paths.ts';
import styles from './Desk.module.css';

/** Those that the server takes. */
const ENDINGS = ['tsx', 'ts', 'jsx', 'js', 'css', 'json', 'svg'].map((ending) => `.${ending}`).join();
type Edit = (make: (now: ExtensionFiles) => ExtensionFiles, label: string) => void;
/** The files at the side. */
export function FileList({ files, chosen, problems, onChoose, edit }: { files: ExtensionFiles; chosen: string | null; problems: readonly CodeProblem[]; onChoose: (path: string) => void; edit: Edit }) {
  const [asking, setAsking] = useState<{ /** null: a new one. */ path: string | null } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const take = async (list: readonly File[]): Promise<void> => {
    if (list.some(({ size }) => size > EXTENSION_LIMITS.bytes)) { say(t('All files together can have 2 MB.'), { bad: true }); return; }
    const read = await Promise.all(list.map(async (file) => ({ path: file.name, text: (await file.text()).replaceAll('\r\n', '\n') })));
    const wrong = read.find(({ path }) => pathProblem(path, []) !== null);
    if (wrong) { say(pathProblem(wrong.path, []) ?? '', { bad: true }); return; }
    const [one] = read;
    if (one) { edit((now) => withFiles(now, read), t('adding files')); onChoose(one.path); }
  };
  return (
    <>
      <ul aria-label={t('Files')}>
        {inOrder(files).map(({ path }) => (
          <li key={path}>
            <button type="button" className={names(path === chosen && styles['chosen'])} aria-current={path === chosen || undefined} onClick={() => { onChoose(path); }}><span>{path}</span>
              {problems.some(({ file }) => file === path) && <><Icon name="warn" size={14} /><b className="unseen">{t(', has problems')}</b></>}</button>
            <MenuButton label={t('More about {name}', { name: path })} items={[
              { label: t('Rename'), icon: 'pencil', why: path === MANIFEST_FILE ? t('It always has this name') : undefined, onSelect: () => { setAsking({ path }); } },
              { label: t('Delete'), icon: 'trash', danger: true, line: true, why: path === MANIFEST_FILE ? t('Every extension needs it') : undefined,
                onSelect: () => { edit((now) => now.filter((one) => one.path !== path), t('deleting {file}', { file: path })); say(t('{file} is deleted. "Undo" brings it back.', { file: path })); } },
            ]} />
          </li>
        ))}
      </ul>
      <Button look="quiet" icon="plus" onClick={() => { setAsking({ path: null }); }}>{t('New file')}</Button>
      <Button look="quiet" icon="upload" onClick={() => { input.current?.click(); }}>{t('Add from this computer')}</Button>
      <input ref={input} type="file" multiple hidden accept={ENDINGS} aria-label={t('Files to add')} onChange={({ target }) => { const list = [...target.files ?? []]; target.value = ''; void take(list); }} />
      {asking && <AskPath files={files} now={asking.path} onClose={() => { setAsking(null); }} onSave={(path) => {
        const { path: before } = asking;
        if (before === null) edit((now) => [...now, { path, text: '' }], t('adding {file}', { file: path })); else edit((now) => now.map((one) => (one.path === before ? { ...one, path } : one)), t('renaming {file}', { file: before }));
        onChoose(path);
      }} />}
    </>
  );
}
function AskPath({ files, now, onSave, onClose }: { files: ExtensionFiles; now: string | null; onSave: (path: string) => void; onClose: () => void }) {
  const [path, setPath] = useState(now ?? '');
  const [error, setError] = useState<string | null>(null);
  const save = (): void => { const problem = pathProblem(path.trim(), files, now); if (problem) { setError(problem); return; } if (path.trim() !== now) onSave(path.trim()); onClose(); };
  return (
    <Dialog title={now === null ? t('New file') : t('Rename {file}', { file: now })} onClose={onClose} onSubmit={save}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" disabled={!path.trim()}>{now === null ? t('Create') : t('Save')}</Button></>}>
      <TextField label={t('Path')} value={path} error={error} maxLength={EXTENSION_LIMITS.pathLength} autoComplete="off" spellCheck={false}
        hint={now === null ? t('For example Card.tsx, parts/Card.tsx or look.css.') : t('Files that import it need the new path too.')}
        onChange={(next) => { setPath(next); setError(null); }} />
    </Dialog>
  );
}
