import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { ReadAttachment } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { IconButton } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Toasts, say } from '../parts/Toasts.tsx';
import { download } from '../parts/saveFile.ts';
import { useLoad } from '../parts/useLoad.ts';
import { useModal } from '../parts/useModal.ts';
import { shownAs, sizeText } from './fileKinds.ts';
import type { Renew } from './renewed.ts';
import styles from './FileViewer.module.css';

const PdfPages = lazy(() => import('./PdfPages.tsx'));
const ZOOMS = [1, 1.5, 2, 3, 5] as const;
/** Pixels for one press of an arrow key. */ const STEP = 80;

/** One file large. Plus and minus change the size. Arrow keys go to the others of the cell, or over an enlarged one. */
export default function FileViewer({ files, renew, openId, onOpen, onClose }: {
  files: readonly ReadAttachment[]; /** Where addresses end. Then each file gets a new one when it is shown or downloaded. */ renew: Renew | undefined; openId: string; onOpen: (id: string) => void; onClose: () => void;
}) {
  const { ref, events } = useModal(onClose);
  const stage = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0);
  const at = files.findIndex(({ id }) => id === openId);
  const file = files[at];
  useEffect(() => { setZoom(0); }, [openId]);
  if (!file) return null;
  const shown = shownAs(file);
  const canZoom = shown === 'picture' || shown === 'pdf';
  const go = (by: number): void => { const next = files[at + by]; if (next) onOpen(next.id); };
  const size = (by: number): void => { if (canZoom) setZoom((now) => Math.min(ZOOMS.length - 1, Math.max(0, now + by))); };
  const onKeyDown = (event: KeyboardEvent): void => {
    events.onKeyDown(event);
    const move = (left: number, top: number): void => { stage.current?.scrollBy(left * STEP, top * STEP); };
    // Someone who has enlarged a picture wants to see the rest of it, not the next one.
    const aside = (by: number): void => { if (zoom > 0) move(by, 0); else go(by); };
    const does = { ArrowLeft: () => { aside(-1); }, ArrowRight: () => { aside(1); }, ArrowUp: () => { move(0, -1); }, ArrowDown: () => { move(0, 1); },
      '+': () => { size(1); }, '=': () => { size(1); }, '-': () => { size(-1); } }[event.key];
    if (does && !event.ctrlKey && !event.metaKey) { event.preventDefault(); does(); }
  };
  return (
    <dialog ref={ref} className={styles['viewer']} aria-label={file.filename} {...events} onKeyDown={onKeyDown}>
      <header>
        <h2>{file.filename}</h2><small>{sizeText(file.size)}{files.length > 1 && t(', {number} of {all}', { number: at + 1, all: files.length })}</small>
        {canZoom && <><IconButton icon="minus" label={t('Smaller (-)')} disabled={zoom === 0} onClick={() => { size(-1); }} /><span className={styles['zoom']}>{(ZOOMS[zoom] ?? 1) * 100}%</span>
          <IconButton icon="plus" label={t('Larger (+)')} disabled={zoom === ZOOMS.length - 1} onClick={() => { size(1); }} /></>}
        <a href={file.url} download={file.filename} className={styles['download']} onClick={renew && ((event) => { void downloadNew(event, file.id, renew); })}><Icon name="download" /> {t('Download')}</a>
        <IconButton icon="cross" label={t('Close')} onClick={onClose} />
      </header>
      <div ref={stage} className={styles['stage']} data-zoom={ZOOMS[zoom]} tabIndex={0} role="group" aria-label={t('File')}>
        {shown !== null && (renew ? <WithNew key={file.id} id={file.id} renew={renew}>{(now) => <Shown file={now} zoom={ZOOMS[zoom] ?? 1} />}</WithNew> : <Shown key={file.id} file={file} zoom={ZOOMS[zoom] ?? 1} />)}
        {shown === null && <p className={styles['none']}>{t('This type of file can\'t be shown here. Download it to open it.')}</p>}
      </div>
      {at > 0 && <div className={styles['before']}><IconButton icon="left" label={t('Previous file')} onClick={() => { go(-1); }} /></div>}
      {at < files.length - 1 && <div className={styles['after']}><IconButton icon="right" label={t('Next file')} onClick={() => { go(1); }} /></div>}
      <Toasts within={ref} />
    </dialog>
  );
}
function Shown({ file, zoom }: { file: ReadAttachment; zoom: number }) {
  switch (shownAs(file)) {
    case 'picture': return <Picture file={file} />;
    case 'pdf': return <Suspense fallback={<Loading />}><PdfPages url={file.url} zoom={zoom} /></Suspense>;
    case 'text': return <TextFile url={file.url} />;
    default: return null;
  }
}
/** The address that it got when it came on the screen stays, so that nothing begins anew while somebody looks at it. */
function WithNew({ id, renew, children }: { id: string; renew: Renew; children: (file: ReadAttachment) => ReactNode }) {
  const loaded = useLoad(id, () => renew(id));
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  return loaded.state === 'ready' ? children(loaded.data) : <Loading />;
}
async function downloadNew(event: MouseEvent, id: string, renew: Renew): Promise<void> {
  event.preventDefault();
  try {
    const { url, filename } = await renew(id);
    download(url, filename);
  } catch (error) { say(messageOf(error), { bad: true }); }
}
function Picture({ file }: { file: ReadAttachment }) {
  const [isBroken, setBroken] = useState(false);
  return isBroken ? <p className={styles['none']}>{t('This picture can\'t be shown here. Download it to open it.')}</p> : <img src={file.url} alt={file.filename} onError={() => { setBroken(true); }} />;
}
/** Text stays text, whatever is in it. */
function TextFile({ url }: { url: string }) {
  const loaded = useLoad(url, async () => {
    const answer = await fetch(url, { credentials: 'same-origin' });
    if (!answer.ok) throw new Error(t('This file can\'t be opened any more.'));
    return answer.text();
  });
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  return loaded.state === 'ready' ? <pre className={styles['text']}>{loaded.data}</pre> : <Loading />;
}
