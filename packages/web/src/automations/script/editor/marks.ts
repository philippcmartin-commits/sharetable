import { syntaxTreeAvailable } from '@codemirror/language';
import { linter, lintGutter } from '@codemirror/lint';
import type { Diagnostic } from '@codemirror/lint';
import { StateEffect, StateField } from '@codemirror/state';
import type { EditorState, Extension } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import type { DecorationSet } from '@codemirror/view';
import { problemsIn } from '../code/problems.ts';
import type { Problem } from '../code/problems.ts';
import { readingOf } from './understanding.ts';
import type { Around } from './understanding.ts';

/** After the last letter. Sooner, every half-written name would be called wrong. */
const QUIET_MS = 500;
/** So long at once a script is read. 2,000 lines need less. */
const READING_MS = 200;
const toDiagnostic = ({ from, to, level, text, fix }: Problem, mayWrite: boolean): Diagnostic => ({
  from, to, severity: level === 'hint' ? 'info' : level, message: text,
  ...(fix && mayWrite ? { actions: [{ name: fix.label, apply(view: EditorView, start: number,
    end: number) { view.dispatch({ changes: { from: start, to: end, insert: fix.insert }, userEvent: 'input.fix' }); } }] } : {}),
});
/** The base or the settings of the step have changed, and the code is looked at again. */
export const lookedAgain = StateEffect.define<null>();
export const problemMarks = (around: Around, mayWrite: boolean): Extension => [
  linter((view) => {
    const reading = readingOf(view.state, around.world, READING_MS);
    if (syntaxTreeAvailable(view.state)) return problemsIn(reading).map((one) => toDiagnostic(one, mayWrite));
    // A very long script is read in pieces. Until its end was reached, the last part would look broken.
    setTimeout(() => { if (view.dom.isConnected) view.dispatch({ effects: lookedAgain.of(null) }); }, 0);
    return [];
  }, { delay: QUIET_MS, needsRefresh: ({ transactions }) => transactions.some(({ effects }) => effects.some((effect) => effect.is(lookedAgain))) }),
  lintGutter(),
];

/** Counted from 1, as errors say them. */
export interface CodePlace { line: number; column: number | null }
/** The line where the last test stopped. null: take the mark away. */
export const markWrong = StateEffect.define<number | null>();
const wrongLine = Decoration.line({ class: 'cm-wrongLine' });
export const wrongMark = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, { changes, effects, startState, state }) {
    let next = marks;
    // Whoever changes the line has seen it.
    if (!changes.empty) next = next.update({ filter: (from) => !changes.touchesRange(from, startState.doc.lineAt(from).to) }).map(changes);
    for (const effect of effects) if (effect.is(markWrong)) next = effect.value === null ? Decoration.none : Decoration.set(wrongLine.range(offsetOf(state, { line: effect.value, column: null })));
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});
/** A place outside of the code, because it was changed since: the nearest one inside. */
export function offsetOf({ doc }: EditorState, { line, column }: CodePlace): number {
  const { from, to } = doc.line(Math.min(Math.max(1, line), doc.lines));
  return Math.min(to, from + Math.max(0, (column ?? 1) - 1));
}
