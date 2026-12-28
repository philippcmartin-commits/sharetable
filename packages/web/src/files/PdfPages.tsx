import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { t } from '@sharetable/shared';
import { Failed, Loading } from '../parts/Loading.tsx';
import { openPdf } from './openPdf.ts';
import styles from './PdfPages.module.css';

/** A page larger than this is drawn with fewer dots. Some phones show nothing at all above it. */
const MOST_DOTS = 16_000_000;

/**
 * The pages of a PDF, drawn by the app. Forms, scripts and links in it do nothing. A page is drawn when it comes near the screen, and its
 * text is there for screen readers.
 */
export default function PdfPages({ url, zoom }: { url: string; zoom: number }) {
  const [file, setFile] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    const task = openPdf({ url });
    task.onPassword = () => { setError(new Error(t('This PDF is protected with a password. Download it to open it.'))); void task.destroy(); };
    task.promise.then(setFile, () => { setError((before) => before ?? new Error(t('This PDF can\'t be shown here. Download it to open it.'))); });
    return () => { void task.destroy(); };
  }, [url]);
  if (error) return <Failed error={error} />;
  if (!file) return <Loading />;
  return <div className={styles['pages']}>{Array.from({ length: file.numPages }, (_, index) => <Page key={index} file={file} number={index + 1} zoom={zoom} />)}</div>;
}
function Page({ file, number, zoom }: { file: PDFDocumentProxy; number: number; zoom: number }) {
  const frame = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [isNear, setNear] = useState(false);
  const [text, setText] = useState('');
  useEffect(() => {
    if (!frame.current) return undefined;
    const seen = new IntersectionObserver((all) => { setNear(all.some(({ isIntersecting }) => isIntersecting)); }, { rootMargin: '800px' });
    seen.observe(frame.current);
    return () => { seen.disconnect(); };
  }, []);
  useEffect(() => {
    let isOver = false;
    let stop: (() => void) | undefined;
    void (async () => {
      const page = await file.getPage(number);
      const [box, room] = [frame.current, page.getViewport({ scale: 1 })];
      if (isOver || !box) return;
      const width = Math.min(900, box.parentElement?.parentElement?.clientWidth ?? 900) * zoom;
      const view = page.getViewport({ scale: width / room.width });
      box.style.width = `${view.width}px`; box.style.height = `${view.height}px`;
      const target = canvas.current;
      if (!isNear || !target) return;
      const sharp = Math.min(devicePixelRatio || 1, Math.sqrt(MOST_DOTS / (view.width * view.height)));
      target.width = Math.round(view.width * sharp); target.height = Math.round(view.height * sharp);
      const drawing = page.render({ canvas: target, viewport: page.getViewport({ scale: (width / room.width) * sharp }) });
      stop = () => { drawing.cancel(); };
      await drawing.promise;
      const { items } = await page.getTextContent();
      if (!isOver) setText(items.map((item) => ('str' in item ? item.str : '')).join(' '));
    })().catch(() => { /* Cancelled because the size changed or the page is far away again. */ });
    return () => { isOver = true; stop?.(); };
  }, [file, number, zoom, isNear]);
  return <figure ref={frame} aria-label={t('Page {number} of {all}', { number, all: file.numPages })} className={styles['page']}>{isNear && <canvas ref={canvas} aria-hidden="true" />}
    <figcaption className="unseen">{text}</figcaption></figure>;
}
