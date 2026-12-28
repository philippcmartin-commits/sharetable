import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { ExtensionFiles, WorkspaceSummary } from '@sharetable/shared';
import { addressOf, call } from '../../../api/call.ts';
import styles from '../../../interfaces/build/head/Head.module.css';
import { Button, IconButton } from '../../../parts/Button.tsx';
import { MenuButton } from '../../../parts/Menu.tsx';
import { download } from '../../../parts/saveFile.ts';
import { say, tell } from '../../../parts/Toasts.tsx';
import { Go } from '../../../shell/Go.tsx';
import { AiAnswer } from '../dialogs/AiAnswer.tsx';
import { AiQuestion } from '../dialogs/AiQuestion.tsx';
import { AboutDialog } from '../dialogs/AboutDialog.tsx';
import { Publish } from '../dialogs/Publish.tsx';
import { Versions } from '../dialogs/Versions.tsx';
import { withFiles } from '../files/paths.ts';
import type { ExtensionState, OpenExtension } from './OpenExtension.ts';

const SAVING = { saved: t('Saved'), waiting: t('Saving…'), saving: t('Saving…'), failed: t('Not saved') } as const;
type Asking = 'publish' | 'versions' | 'about' | 'question' | 'answer';
interface HeadProps { workspace: WorkspaceSummary; open: OpenExtension; state: ExtensionState; /** Something in the code is wrong. */ isBroken: boolean; edit: (make: (files: ExtensionFiles) => ExtensionFiles, label: string) => void }
/** How the extension stands, and what can be done with all of it. */
export function DeskHead({ workspace, open, state: { view, history, saving, conflict }, isBroken, edit }: HeadProps) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const params = { workspaceId: workspace.id, extensionId: view.id };
  const isOpen = saving !== 'saved' || conflict !== null;
  const hasChanges = view.newest === null || view.hasChanges || isOpen;
  const [tone, badge] = view.newest === null ? ['', t('Not published')] : hasChanges ? ['open', t('Changes not published')] : ['on', t('Version {version}', { version: String(view.newest) })];
  const [undoing, redoing] = [history.past.at(-1)?.label, history.future.at(-1)?.label];
  const publish = async (): Promise<void> => {
    if (!await open.flush()) { say(t('The last changes are not saved yet, so nothing can be published.'), { bad: true }); return; }
    setAsking('publish');
  };
  const save = async (): Promise<void> => { if (await open.flush()) download(addressOf('saveExtensionFile', params)); else say(t('The last changes are not saved yet.'), { bad: true }); };
  const close = (): void => { setAsking(null); };
  return (
    <header className={styles['head']}>
      <Go to={{ page: 'extensions', workspaceId: workspace.id, extensionId: null }}>{t('Extensions')}</Go>
      <h1>{view.name}</h1>
      <span className={styles['badge']} data-tone={tone}>{badge}</span>
      <span role="status" className={styles['saving']} data-saving={conflict ? 'failed' : saving}>{conflict ? SAVING.failed : SAVING[saving]}</span>
      <span className={styles['space']} />
      <div className={styles['actions']}>
        <IconButton icon="undo" label={undoing ? t('Undo {what}', { what: undoing }) : t('Undo')} disabled={!undoing} onClick={() => { open.undo(); void open.flush(); }} />
        <IconButton icon="redo" label={redoing ? t('Redo {what}', { what: redoing }) : t('Redo')} disabled={!redoing} onClick={() => { open.redo(); void open.flush(); }} />
        <Button icon="copy" onClick={() => { setAsking('question'); }}>{t('Ask an AI')}</Button>
        <Button onClick={() => { setAsking('answer'); }}>{t('Put in its answer')}</Button>
        {hasChanges && <Button look="main" disabled={isBroken} title={isBroken ? t('First the problems in the code have to go') : undefined} onClick={() => { tell(publish()); }}>{t('Publish')}</Button>}
        <MenuButton label={t('More about this extension')} items={[
          { label: t('Name and description'), icon: 'pencil', onSelect: () => { setAsking('about'); } },
          { label: t('Versions'), icon: 'history', why: view.newest === null ? t('It was never published') : undefined, onSelect: () => { setAsking('versions'); } },
          { label: t('Save as a file'), icon: 'download', onSelect: () => { tell(save()); } },
        ]} />
      </div>
      {asking === 'publish' && <Publish params={params} view={view} onClose={close} onPublish={async (note) => {
        const next = await call('publishExtension', { params, body: { ifRevision: view.revision, note } });
        open.update(next);
        say(t('Version {version} of "{name}" is published. Where it is in use already, somebody decides when it is taken.', { version: String(next.newest), name: next.name }));
      }} />}
      {asking === 'versions' && <Versions params={params} onClose={close} onTake={(version, files) => {
        edit(() => files, t('going back to version {version}', { version: String(version) }));
        say(t('The draft is version {version} again. "Undo" brings back what was there.', { version: String(version) }));
      }} />}
      {asking === 'about' && <AboutDialog name={view.name} description={view.description} onClose={close} onSave={async (body) => { await open.flush(); open.update(await call('updateExtension', { params, body })); }} />}
      {asking === 'question' && <AiQuestion files={history.now} onClose={close} />}
      {asking === 'answer' && <AiAnswer files={history.now} onClose={close} onTake={(files) => {
        edit((now) => withFiles(now, files), t('the answer of an AI'));
        say(t('The files are in the draft. Read them before you publish. "Undo" takes them out again.'));
      }} />}
    </header>
  );
}
