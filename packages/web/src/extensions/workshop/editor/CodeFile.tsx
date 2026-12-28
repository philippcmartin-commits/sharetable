import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { t } from '@sharetable/shared';
import type { CodeProblem, ExtensionManifest } from '@sharetable/shared';
import { openEditor } from '../../../automations/script/editor/openEditor.ts';
import type { OpenEditor } from '../../../automations/script/editor/openEditor.ts';
import { languageOf } from './language.ts';

interface CodeFileProps {
  path: string; text: string; needs: ExtensionManifest['needs'] | null; problems: readonly CodeProblem[]; className: string | undefined;
  editor: RefObject<OpenEditor | null>; onText: (text: string) => void; onLeaving: (isLeaving: boolean) => void;
}
/** One file in the editor. With another path it is another editor, so the undo of letters belongs to one file. */
export function CodeFile({ path, text, needs, problems, className, editor, onText, onLeaving }: CodeFileProps) {
  const place = useRef<HTMLDivElement>(null);
  const latest = useRef({ text, needs, onText, onLeaving });
  Object.assign(latest.current, { needs, onText, onLeaving });
  useEffect(() => {
    const host = place.current;
    if (!host) return undefined;
    const now = latest.current;
    const open = openEditor(host.shadowRoot ?? host.attachShadow({ mode: 'open' }), {
      code: now.text, label: t('Code of {file}', { file: path }), knows: languageOf(path, () => now.needs), mayWrite: true, onCount: () => {},
      onLeaving: (is) => { now.onLeaving(is); }, onCode: (code) => { now.text = code; now.onText(code); },
    });
    editor.current = open;
    return () => { editor.current = null; open.close(); };
  }, [editor, path]);
  // An undo of the page, an answer of an AI, or somebody else.
  useEffect(() => { if (text !== latest.current.text) { latest.current.text = text; editor.current?.replace(text); } }, [editor, text]);
  useEffect(() => { editor.current?.show(problems.filter(({ line }) => line > 0)); }, [editor, path, problems]);
  return <div ref={place} className={className} />;
}
