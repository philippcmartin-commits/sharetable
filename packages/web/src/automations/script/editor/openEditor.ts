import { acceptCompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput } from '@codemirror/language';
import { forEachDiagnostic, lintKeymap, openLintPanel, setDiagnostics } from '@codemirror/lint';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { EditorState, Prec, Transaction } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { EditorView, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers } from '@codemirror/view';
import { t } from '@sharetable/shared';
import { look } from './look.ts';
import { lookedAgain, markWrong, offsetOf } from './marks.ts';
import type { CodePlace } from './marks.ts';

export interface Counted { wrong: number; hints: number }
interface Wishes {
  code: string; /** What it is, for those who don't see it: "Code of the script". */ label: string;
  /** The language, and everything that knows what the code is about. */ knows: Extension; mayWrite: boolean; onCode: (code: string) => void; onCount: (count: Counted) => void;
  /** Tab leaves the code for a moment, and Escape goes on to the window. */ onLeaving: (isLeaving: boolean) => void;
}
/** What the window can do with the open editor. */
export interface OpenEditor {
  focus(): void; close(): void; /** The world is another one: names are looked at again. */ lookAgain(): void;
  /** Somebody else has changed the code. That is no step of the own undo. */ replace(code: string): void;
  insert(text: string): void; goTo(place: CodePlace): void; mark(line: number | null): void; /** Problems that were found elsewhere, each in its line. */ show(problems: readonly { line: number; text: string }[]): void; showProblems(): void;
}
/** The words of the search, as the rest of the app writes its buttons. */
const PHRASES = {
  next: t('Next|match'), previous: t('Previous|match'), all: t('All|matches'), 'match case': t('Match case'), regexp: t('Pattern'), 'by word': t('Whole words'), replace: t('Replace'), 'replace all': t('Replace all'), close: t('Close'),
  Diagnostics: t('Problems'), 'No diagnostics': t('No diagnostics'), Find: t('Find'), 'current match': t('current match'), 'on line': t('on line'), Completions: t('Completions'),
  'replaced match on line $': t('replaced match on line $'), 'replaced $ matches': t('replaced $ matches'),
};
/** So long after Escape, Tab goes to the next button and a second Escape to the window. */
const LEAVING_MS = 5000;

/** The editor in a shadow root: there its styles are style sheets made by the script, which the Content-Security-Policy allows. A <style> in the page it would refuse. */
export function openEditor(root: ShadowRoot, { code, label, knows, mayWrite, onCode, onCount, onLeaving }: Wishes): OpenEditor {
  let escapes = { last: 0, before: 0 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let counted = '';
  const stay = (): void => { clearTimeout(timer); timer = undefined; onLeaving(false); };
  const leave = (view: EditorView): boolean => {
    if (Date.now() - escapes.before < LEAVING_MS) return false;
    view.setTabFocusMode(LEAVING_MS);
    clearTimeout(timer);
    timer = setTimeout(stay, LEAVING_MS);
    onLeaving(true);
    return true;
  };
  const view = new EditorView({
    root, parent: root,
    state: EditorState.create({ doc: code, extensions: [
      lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), drawSelection(), dropCursor(), indentOnInput(), bracketMatching(), closeBrackets(), highlightActiveLine(),
      highlightSelectionMatches(), search({ top: true }), EditorView.lineWrapping, EditorState.tabSize.of(2), knows, look,
      EditorState.readOnly.of(!mayWrite), EditorState.phrases.of(PHRASES),
      EditorView.contentAttributes.of({ 'aria-label': mayWrite ? t('{label}. Escape, then Tab leaves it.', { label }) : t('{label}, only to read. Escape, then Tab leaves it.', { label }), spellcheck: 'false', autocapitalize: 'off',
        autocorrect: 'off' }),
      EditorView.domEventObservers({
        keydown({ key }) { if (key === 'Escape') escapes = { last: Date.now(), before: escapes.last };
          else if (!/^(Tab|Shift|Control|Alt|Meta)$/.test(key)) { escapes = { last: 0, before: 0 }; if (timer) stay(); } },
        blur() { escapes = { last: 0, before: 0 }; if (timer) stay(); },
      }),
      keymap.of([{ key: 'Tab', run: acceptCompletion }, ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, ...lintKeymap,
        ...(mayWrite ? [indentWithTab] : [])]),
      Prec.lowest(keymap.of([{ key: 'Escape', run: leave }])),
      EditorView.updateListener.of(({ docChanged, state, transactions }) => {
        if (docChanged && !transactions.some((one) => one.annotation(Transaction.remote))) onCode(state.doc.toString());
        const count: Counted = { wrong: 0, hints: 0 };
        forEachDiagnostic(state, ({ severity }) => { if (severity === 'info') count.hints += 1; else count.wrong += 1; });
        const now = JSON.stringify(count);
        if (now !== counted) { counted = now; onCount(count); }
      }),
    ] }),
  });
  return {
    focus() { view.focus(); }, close() { clearTimeout(timer); view.destroy(); }, lookAgain() { view.dispatch({ effects: lookedAgain.of(null) }); },
    replace(next) {
      const now = view.state.doc.toString();
      let start = 0;
      while (start < now.length && start < next.length && now[start] === next[start]) start += 1;
      let end = 0;
      while (end < now.length - start && end < next.length - start && now[now.length - 1 - end] === next[next.length - 1 - end]) end += 1;
      view.dispatch({ changes: { from: start, to: now.length - end, insert: next.slice(start, next.length - end) }, annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)] });
    },
    insert(text) { view.dispatch(view.state.replaceSelection(text), { userEvent: 'input.paste', scrollIntoView: true }); view.focus(); },
    goTo(place) { const anchor = offsetOf(view.state, place); view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) }); view.focus(); },
    mark(line) { view.dispatch({ effects: markWrong.of(line) }); },
    show(problems) {
      const { state } = view;
      view.dispatch(setDiagnostics(state, problems.map(({ line, text }) => { const { from, to } = state.doc.lineAt(offsetOf(state, { line, column: null })); return { from, to, severity: 'error' as const, message: text }; })));
    },
    showProblems() { openLintPanel(view); },
  };
}
