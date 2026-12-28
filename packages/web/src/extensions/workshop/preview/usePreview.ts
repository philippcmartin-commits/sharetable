import { useEffect, useRef, useState } from 'react';
import type { CodeProblem, ExtensionDraft } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { sameContent } from '../../../drafts/sameContent.ts';
import type { Runnable } from '../../frame/Frame.tsx';

export interface Translated { /** The last code without mistakes. */ runs: Runnable | null; problems: readonly CodeProblem[]; error: unknown; isWorking: boolean; again: () => void }
const NONE: readonly CodeProblem[] = [];
/** The saved draft, translated by the server whenever it has changed. While something is wrong in it, what worked before goes on. */
export function usePreview(workspaceId: string, { id: extensionId, revision, name }: Pick<ExtensionDraft, 'id' | 'revision' | 'name'>): Translated {
  const [state, setState] = useState<{ of: string | null; runs: Runnable | null; problems: readonly CodeProblem[]; error: unknown }>({ of: null, runs: null, problems: NONE, error: null });
  const [turn, setTurn] = useState(0);
  const title = useRef(name);
  title.current = name;
  useEffect(() => {
    let isOver = false;
    call('previewExtension', { params: { workspaceId, extensionId } }).then((answer) => {
      if (isOver) return;
      setState(({ runs }) => {
        if (!answer.ok) return { of: revision, runs, problems: answer.problems, error: null };
        const next: Runnable = { name: title.current, code: answer.code, css: answer.css, manifest: answer.manifest };
        // The same code again, for example after another name: it doesn't begin anew.
        return { of: revision, runs: runs && sameContent([runs.code, runs.css, runs.manifest], [next.code, next.css, next.manifest]) ? runs : next, problems: NONE, error: null };
      });
    }, (error: unknown) => { if (!isOver) setState((before) => ({ ...before, of: revision, error })); });
    return () => { isOver = true; };
  }, [workspaceId, extensionId, revision, turn]);
  return { ...state, isWorking: state.of !== revision, again: () => { setTurn((times) => times + 1); } };
}
