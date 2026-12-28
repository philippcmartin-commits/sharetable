import { useEffect, useMemo, useRef, useState } from 'react';
import { EXTENSION_FRAME } from '@sharetable/shared';
import type { ExtensionCode, Id } from '@sharetable/shared';
import { openFrame } from '@sharetable/extension-kit/host';
import type { EndReason } from '@sharetable/extension-kit/host';
import { useIsStranger } from '../../interfaces/link/stranger.ts';
import { useMedia } from '../../parts/useMedia.ts';
import { signedInAs } from '../../state/session.ts';
import { useTheme } from '../../state/theme.ts';
import { OpenedFile } from './files/OpenedFile.tsx';
import type { FileShown } from './files/wireFiles.ts';
import { shapeOf, surroundingsOf } from './held.ts';
import type { AllHeld } from './held.ts';
import { markRunning, noteStuck } from './lastTime.ts';
import { wire } from './wiring.ts';
import styles from './Frame.module.css';

/** `hangs`: it hasn't answered for a while. The others: see `EndReason`. */
export type Stopped = EndReason | 'hangs';
export type Trouble = { text: string; file: string | null; line: number | null };
export type Runnable = Pick<ExtensionCode, 'name' | 'code' | 'css' | 'manifest'>;
interface FrameProps {
  /** Where it runs, to remember if it got stuck. */ place: string; runs: Runnable; held: AllHeld; settings: Readonly<Record<string, unknown>>; timeZone: string;
  /** Instead of that of the app. */ theme?: 'light' | 'dark' | undefined;
  onOpen: (table: string, recordId: Id<'record'>) => void; onStop: (why: Stopped) => void;
  onShown?: (() => void) | undefined; /** The extension changed something in this table. */ onChanged?: ((table: string) => void) | undefined;
  /** For the person who writes it. */ onTrouble?: ((trouble: Trouble) => void) | undefined;
}
/** After the first question without an answer. A slow computer gets this long too. */
const PATIENCE_MS = 6000;

/** An extension in its closed frame. The only place in the app that makes one. Another code, other tables or other fields: it begins anew. */
export function Frame({ place, runs, held, settings, timeZone, theme, ...events }: FrameProps) {
  const box = useRef<HTMLDivElement>(null);
  const chosen = useTheme();
  const isDark = useMedia('(prefers-color-scheme: dark)');
  const looks = theme ?? (chosen === 'system' ? (isDark ? 'dark' : 'light') : chosen);
  const isStranger = useIsStranger();
  const now = useMemo(() => surroundingsOf(held, runs.manifest, { settings, person: isStranger ? NOBODY : thisPerson(), theme: looks, timeZone }), [isStranger, held, runs, settings, looks, timeZone]);
  const latest = useRef({ now, held, events });
  latest.current = { now, held, events };
  const running = useRef<{ now: typeof now; tell: (next: typeof now) => void } | null>(null);
  const shape = shapeOf(held);
  const [shown, setShown] = useState<FileShown | null>(null);

  useEffect(() => {
    const inside = box.current;
    if (!inside) return undefined;
    let late: ReturnType<typeof setTimeout> | undefined;
    const unmark = markRunning(place);
    const { renew, close, ...wiring } = wire({
      name: runs.name, held: () => latest.current.held, onOpen: (...given) => { latest.current.events.onOpen(...given); }, onChanged: (table) => { latest.current.events.onChanged?.(table); },
      // What somebody looks at stays until they close it.
      onFile: (file) => { setShown((before) => before ?? file); }, onRefused: (text) => { latest.current.events.onTrouble?.({ text, file: null, line: null }); },
    });
    const leave = (): void => { clearTimeout(late); running.current = null; close(); unmark(); };
    const stop = (why: Stopped): void => { frame.end(); leave(); if (why === 'hangs') noteStuck(place); latest.current.events.onStop(why); };
    const frame = openFrame(inside as unknown as Parameters<typeof openFrame>[0], { address: EXTENSION_FRAME, title: runs.name, ...runs, now: latest.current.now }, {
      ...wiring, trouble: (trouble) => { latest.current.events.onTrouble?.(trouble); }, shown: () => { latest.current.events.onShown?.(); },
      hangs(isHanging) { clearTimeout(late); if (isHanging) late = setTimeout(() => { stop('hangs'); }, PATIENCE_MS); }, ended: stop,
    });
    running.current = { now: latest.current.now, tell: (next) => { frame.update(next); renew(); } };
    return () => { frame.end(); leave(); };
  }, [place, runs, shape]);
  useEffect(() => { if (running.current && running.current.now !== now) { running.current.now = now; running.current.tell(now); } }, [now]);
  return <><div ref={box} className={styles['frame']} /><OpenedFile shown={shown} onShow={setShown} /></>;
}
/** Also for whoever tries out what strangers get to see. */
const NOBODY = { id: '', name: '' };
/** The name that others see. Whoever looks at a base as somebody else sees the extension as that person does. */
function thisPerson(): { id: string; name: string } {
  const info = signedInAs();
  return { id: (info?.viewingAs ? info.viewingAs.userId : info?.user.id) ?? '', name: info?.viewingAs?.name ?? info?.user.name ?? '' };
}
