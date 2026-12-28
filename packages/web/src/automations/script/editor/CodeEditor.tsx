import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { javascriptLanguage } from '@codemirror/lang-javascript';
import { t } from '@sharetable/shared';
import { completion } from './completion.ts';
import { problemMarks, wrongMark } from './marks.ts';
import { openEditor } from './openEditor.ts';
import type { Counted, OpenEditor } from './openEditor.ts';
import type { Around } from './understanding.ts';

/** The code. It begins with `first` and keeps itself: what is written goes to `onCode`, and what comes from elsewhere goes in through `editor`. */
export function CodeEditor({ editor, first, world, withIds, mayWrite, className, ...hears }: Around & {
  editor: RefObject<OpenEditor | null>; first: string; mayWrite: boolean; className: string | undefined;
  onCode: (code: string) => void; onCount: (count: Counted) => void; onLeaving: (isLeaving: boolean) => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const latest = useRef({ code: first, around: { world, withIds }, hears });
  latest.current.hears = hears;
  useEffect(() => {
    const host = place.current;
    if (!host) return undefined;
    const now = latest.current;
    const open = openEditor(host.shadowRoot ?? host.attachShadow({ mode: 'open' }), {
      code: now.code, label: t('Code of the script'), knows: [javascriptLanguage, completion(now.around), problemMarks(now.around, mayWrite), wrongMark], mayWrite,
      onCount: (count) => { now.hears.onCount(count); }, onLeaving: (is) => { now.hears.onLeaving(is); },
      onCode: (code) => { now.code = code; now.hears.onCode(code); },
    });
    editor.current = open;
    return () => { editor.current = null; open.close(); };
  }, [editor, mayWrite]);
  useEffect(() => { Object.assign(latest.current.around, { world, withIds }); editor.current?.lookAgain(); }, [editor, world, withIds]);
  return <div ref={place} className={className} />;
}
