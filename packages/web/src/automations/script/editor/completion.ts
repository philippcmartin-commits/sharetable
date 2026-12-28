import { autocompletion, completeFromList, ifNotIn, pickedCompletion } from '@codemirror/autocomplete';
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { localCompletionSource, snippets } from '@codemirror/lang-javascript';
import type { Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { offersAt } from '../code/offers.ts';
import type { Offer } from '../code/offers.ts';
import { writeOffer } from '../code/writing.ts';
import { readingOf } from './understanding.ts';
import type { Around } from './understanding.ts';

const NAMES: ReadonlySet<Offer['kind']> = new Set(['table', 'field', 'view', 'input', 'secret', 'output', 'option']);
/** Not inside of these, where a word of the language has no place. */
const ELSEWHERE = ['String', 'TemplateString', 'LineComment', 'BlockComment', 'RegExp', 'PropertyName', 'PropertyDefinition', 'VariableDefinition', '.', '?.'];
const words = ifNotIn(ELSEWHERE, completeFromList([
  // Modules and classes of the list that the package brings have no use here.
  ...snippets.filter(({ label }) => !/^(class|import)/.test(label)),
  ...['await', 'async', 'const', 'let', 'return', 'throw', 'new', 'typeof', 'true', 'false', 'null', 'undefined', 'break', 'continue'].map((label): Completion => ({ label, type: 'keyword' })),
]));

/** `index`: where several fit equally well, they stay in their order, so that the usual function stands first. */
const toCompletion = (offer: Offer, index: number, around: Around): Completion => ({
  label: offer.label, detail: offer.detail, type: offer.kind, ...(offer.info === '' ? {} : { info: offer.info }), boost: (NAMES.has(offer.kind) ? 1 : 0) - index / 1000,
  apply(view: EditorView, completion: Completion, from: number, to: number) {
    const { insert, cursor, ...range } = writeOffer(view.state.doc.toString(), from, to, offer, around.withIds, readingOf(view.state, around.world).tree);
    view.dispatch({ changes: { ...range, insert }, selection: { anchor: cursor }, annotations: pickedCompletion.of(completion), userEvent: 'input.complete', scrollIntoView: true });
  },
});
/** Names of the base, the step and the functions, then those of the script itself, then the words of the language. */
export function completion(around: Around): Extension {
  const ours = ({ state, pos, explicit }: CompletionContext): CompletionResult | null => {
    const found = offersAt(readingOf(state, around.world), pos, explicit);
    if (!found) return null;
    const isText = /^['"`]$/.test(state.sliceDoc(found.from - 1, found.from));
    return { from: found.from, options: found.offers.map((offer, index) => toCompletion(offer, index, around)), validFor: isText ? /^[^'"`\n]*$/ : /^[\p{L}\p{N}_$]*$/u };
  };
  return autocompletion({ override: [ours, localCompletionSource, words], icons: false, maxRenderedOptions: 200 });
}
