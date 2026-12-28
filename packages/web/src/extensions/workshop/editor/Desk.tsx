import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { ExtensionDraft, ExtensionFiles, WorkspaceSummary } from '@sharetable/shared';
import { messageOf } from '../../../api/ApiError.ts';
import type { OpenEditor } from '../../../automations/script/editor/openEditor.ts';
import { tellLost } from '../../../drafts/lost.ts';
import { useUndoKeys } from '../../../drafts/useUndoKeys.ts';
import { Button } from '../../../parts/Button.tsx';
import { useMedia } from '../../../parts/useMedia.ts';
import { useStore } from '../../../state/store.ts';
import type { Trouble } from '../../frame/Frame.tsx';
import { inOrder, withText } from '../files/paths.ts';
import { savedNeeds } from '../files/savedNeeds.ts';
import { Preview } from '../preview/Preview.tsx';
import { usePreview } from '../preview/usePreview.ts';
import { CodeFile } from './CodeFile.tsx';
import { DeskHead } from './DeskHead.tsx';
import { FileList } from './FileList.tsx';
import { OpenExtension } from './OpenExtension.ts';
import { Said } from './Said.tsx';
import styles from './Desk.module.css';

const PARTS = [['files', t('Files')], ['code', t('Code')], ['preview', t('Preview')]] as const;
type Part = (typeof PARTS)[number][0];
/** More than this nobody reads, and an extension that fails with every drawing says a lot. */
const MOST_TROUBLES = 50;

/** Files, code and preview of one extension. Every letter is saved by itself as a draft. */
export function Desk({ workspace, first }: { workspace: WorkspaceSummary; first: ExtensionDraft }) {
  const [open] = useState(() => { const made: OpenExtension = new OpenExtension(first, { workspaceId: workspace.id, extensionId: first.id }, () => { tellLost(first.name, () => made); }); return made; });
  const state = useStore(open.state);
  const { view, history: { now: files }, conflict, saving, error } = state;
  useEffect(() => { open.open(); return () => { void open.close(); }; }, [open]);
  useUndoKeys(open);
  const translated = usePreview(workspace.id, view);
  const isWide = useMedia('(min-width: 1000px)');
  const [part, setPart] = useState<Part>('code');
  const [wanted, setWanted] = useState('App.tsx');
  const [troubles, setTroubles] = useState<readonly Trouble[]>([]);
  const [isLeaving, setLeaving] = useState(false);
  const editor = useRef<OpenEditor | null>(null);
  const shown = files.find(({ path }) => path === wanted) ?? inOrder(files).find(({ path }) => path.startsWith('App.')) ?? inOrder(files)[0]; // no text
  const needs = useMemo(() => savedNeeds(files), [files]);
  // Another code: what the one before it said is over.
  useEffect(() => { setTroubles([]); }, [translated.runs]);
  const inFile = useMemo(() => translated.problems.filter(({ file }) => file === shown?.path), [translated.problems, shown?.path]);
  const goTo = ({ file, line }: { file: string | null; line: number | null }): void => {
    if (file === null) return;
    setWanted(file);
    setPart('code');
    // The editor of the other file is there after the next drawing.
    requestAnimationFrame(() => { requestAnimationFrame(() => { editor.current?.goTo({ line: Math.max(1, line ?? 1), column: null }); }); });
  };
  const edit = (make: (now: ExtensionFiles) => ExtensionFiles, label: string, topic?: string): void => { open.edit(make, label, topic); };
  const onTabs = (event: KeyboardEvent): void => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const next = by && PARTS[PARTS.findIndex(([one]) => one === part) + by];
    if (next) { setPart(next[0]); document.getElementById(`desk-${next[0]}`)?.focus(); }
  };
  const pane = (one: Part, content: ReactNode) => (
    <section className={styles[one]} hidden={!isWide && one !== part}
      {...(isWide ? { 'aria-label': PARTS.find(([key]) => key === one)?.[1] } : { role: 'tabpanel', id: `desk-${one}-panel`, 'aria-labelledby': `desk-${one}` })}>{content}</section>
  );
  return (
    <div className={styles['desk']}>
      <DeskHead workspace={workspace} open={open} state={state} isBroken={translated.problems.length > 0} edit={edit} />
      {conflict && (
        <div role="alert" className={styles['notice']}>
          <p><strong>{conflict.changedBy ? t('{name} has changed this extension in the meantime.', { name: conflict.changedBy.name }) : t('Somebody else has changed this extension in the meantime.')}</strong>
            {' '}{t('Yours isn\'t saved yet. If you take theirs, "Undo" brings yours back.')}</p>
          <Button onClick={() => { open.takeTheirs(); }}>{t('Take their version')}</Button><Button onClick={() => { open.keepMine(); }}>{t('Keep mine')}</Button>
        </div>
      )}
      {!conflict && saving === 'failed' && <div role="alert" className={styles['notice']}><p>{t('Your last changes aren\'t saved: {error}',
        { error: messageOf(error) })}</p><Button onClick={() => { void open.flush(); }}>{t('Try again')}</Button></div>}
      {!isWide && (
        <div role="tablist" aria-label={t('Parts of the editor')} className={styles['tabs']} onKeyDown={onTabs}>
          {PARTS.map(([one, name]) => <button key={one} id={`desk-${one}`} type="button" role="tab" tabIndex={one === part ? 0 : -1}
            aria-selected={one === part} aria-controls={`desk-${one}-panel`} onClick={() => { setPart(one); }}>{name}</button>)}
        </div>
      )}
      <div className={styles['parts']}>
        {pane('files', <FileList files={files} chosen={shown?.path ?? null} problems={translated.problems} onChoose={(path) => { setWanted(path); setPart('code'); }} edit={edit} />)}
        {pane('code', shown ? (
          <>
            <h2 className={styles['path']}>{shown.path}</h2>
            <CodeFile key={shown.path} path={shown.path} text={shown.text} needs={needs} problems={inFile} className={styles['editor']} editor={editor} onLeaving={setLeaving}
              onText={(text) => { edit((now) => withText(now, shown.path, text), t('writing in {file}', { file: shown.path }), `code ${shown.path}` /* no text */); }} />
            <p role="status" className={styles['keys']}>{isLeaving ? t('Tab leaves the code now.') : t('Escape, then Tab: leave the code')}</p>
            <Said translated={translated} troubles={troubles} onGoTo={goTo} onClear={() => { setTroubles([]); }} />
          </>
        ) : <p className={styles['keys']}>{t('There is no file yet.')}</p>)}
        {pane('preview', <Preview extensionId={view.id} bases={workspace.bases.filter(({ onlyInterfaces }) => !onlyInterfaces)} runs={translated.runs} onStart={() => { setTroubles([]); }}
          onTrouble={(one) => { setTroubles((before) => (before.length >= MOST_TROUBLES ? before : [...before, one])); }} />)}
      </div>
    </div>
  );
}
