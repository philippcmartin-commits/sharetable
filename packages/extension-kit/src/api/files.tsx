import { useEffect, useMemo, useRef, useState } from 'react';
import type { FramePicture, ReadAttachment, ReadCell } from '@sharetable/shared';
import { askPicture, say } from '../frame/port.ts';
import { fieldNamed } from './around.ts';
import type { RecordItem } from './useRecords.ts';
import { itemsOf } from './values.ts';

/** What an extension knows of a file, and where it stands. */
type FileInfo = Pick<ReadAttachment, 'id' | 'filename' | 'type' | 'size'>;
interface FileAt { record: RecordItem; field: string; file: FileInfo }

/** The files in a field, also in a lookup of files. */
export const filesOf = (record: RecordItem, field: string): FileInfo[] => itemsOf(record.fields[field] as ReadCell | undefined).filter((item): item is ReadAttachment => typeof item === 'object' && 'filename' in item);
/** Shows the file in a window of the app, where people can also download it. */
export function openFile({ record, field, file }: FileAt): void {
  fieldNamed(record.table, field);
  say({ kind: 'openFile', table: record.table, record: record.id, field, file: file.id });
  const before = document.activeElement;
  // The window of the app takes the focus out of the frame, and the browser gives it back to the frame as a whole.
  const back = (): void => { if (document.activeElement === document.body && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }); };
  addEventListener('blur', () => { addEventListener('focus', back, { once: true }); }, { once: true });
}

/** Previews that were drawn already, so that going back and forth asks for nothing twice. The oldest goes first. */
const known = new Map<string, Blob | null>();
const MOST_KNOWN = 300;
function keep(key: string, picture: FramePicture | null): Blob | null {
  const blob = picture && new Blob([picture.bytes], { type: picture.type });
  known.delete(key);
  known.set(key, blob);
  for (const oldest of known.keys()) { if (known.size <= MOST_KNOWN) break; known.delete(oldest); }
  return blob;
}

interface Preview { /** For `<img src>`. null: not there yet, or there is none. */ address: string | null; isLoading: boolean; error: string | null }
interface Came { key: string; blob: Blob | null; error: string | null; /** What the record was like when it failed. */ of: RecordItem | null }
/** A small picture of a file, drawn by the app: pictures, the first page of a PDF, the beginning of a text. null: don't ask for one yet. */
export function useFilePreview(at: FileAt | null): Preview {
  const key = at && [at.record.table, at.record.id, at.field, at.file.id].join(' ');
  const [came, setCame] = useState<Came | null>(null);
  const latest = useRef(at);
  latest.current = at;
  const mine = came?.key === key ? came : null;
  const [turn, setTurn] = useState(0);
  // One that was refused is asked for again when the record comes anew: its list may have been on the way.
  useEffect(() => { if (mine?.of && at && mine.of !== at.record) setTurn((before) => before + 1); }, [mine, at?.record]);
  useEffect(() => {
    const now = latest.current;
    if (key === null || !now) return undefined;
    const before = known.get(key);
    if (before !== undefined) { setCame({ key, blob: before, error: null, of: null }); return undefined; }
    const { record, field, file } = now;
    fieldNamed(record.table, field);
    const { picture, forget } = askPicture({ table: record.table, record: record.id, field, file: file.id });
    picture.then((drawn) => { setCame({ key, blob: keep(key, drawn), error: null, of: null }); }, (error: Error) => { setCame({ key, blob: null, error: error.message, of: record }); });
    return forget;
  }, [key, turn]);
  const blob = mine?.blob ?? null;
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return undefined;
    const made = URL.createObjectURL(blob);
    setAddress(made);
    return () => { setAddress(null); URL.revokeObjectURL(made); };
  }, [blob]);
  return useMemo(() => ({ address: blob && address, isLoading: key !== null && mine === null, error: mine?.error ?? null }), [blob, address, key, mine]);
}

/** Beyond the edge of the screen a preview is asked for before somebody gets there. */
const NEAR = '300px';
const endingOf = (filename: string): string => /\.([A-Za-z0-9]{1,5})$/.exec(filename)?.[1]?.toUpperCase() ?? '';
/** The preview of a file, or a tile with its kind where there is none. Asks only when it comes near the screen. */
export function FilePreview({ record, field, file, alt, className }: FileAt & { alt?: string; className?: string }) {
  const place = useRef<HTMLSpanElement>(null);
  const [isNear, setNear] = useState(false);
  useEffect(() => {
    if (!place.current || isNear) return undefined;
    const seen = new IntersectionObserver((all) => { if (all.some(({ isIntersecting }) => isIntersecting)) setNear(true); }, { root: document, rootMargin: NEAR });
    seen.observe(place.current);
    return () => { seen.disconnect(); };
  }, [isNear]);
  const { address, isLoading } = useFilePreview(isNear ? { record, field, file } : null);
  const says = alt ?? file.filename;
  return (
    <span ref={place} className={['st-file', className].filter(Boolean).join(' ')} aria-busy={isLoading || undefined} {...(address ? {} : { role: 'img', 'aria-label': says })}>
      {address ? <img src={address} alt={says} /> : <span aria-hidden="true">{endingOf(file.filename) || '…'}</span>}
    </span>
  );
}
