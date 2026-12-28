import { autocompletion, completeFromList, ifNotIn } from '@codemirror/autocomplete';
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { jsxLanguage, localCompletionSource, tsxLanguage, typescriptLanguage } from '@codemirror/lang-javascript';
import { lintGutter } from '@codemirror/lint';
import type { Extension } from '@codemirror/state';
import type { ExtensionManifest } from '@sharetable/shared';
import { kitOffers, offersFor } from './offers.ts';
import type { Offer } from './offers.ts';

const LANGUAGES: Readonly<Record<string, Extension>> = { tsx: tsxLanguage, ts: typescriptLanguage, jsx: jsxLanguage, js: jsxLanguage };
// Kinds of nodes, no text.
const ELSEWHERE = ['String', 'TemplateString', 'LineComment', 'BlockComment', 'RegExp', 'PropertyName', 'PropertyDefinition', 'VariableDefinition', 'JSXText', '.', '?.'];
const words = ifNotIn(ELSEWHERE, completeFromList(['import', 'export', 'default', 'from', 'function', 'const', 'let', 'return', 'async', 'await', 'if', 'else', 'for', 'of', 'try', 'catch', 'true', 'false', 'null',
  'undefined', 'interface', 'type', 'className'].map((label): Completion => ({ label, type: 'keyword' }))));
const toCompletion = ({ label, detail, info, kind }: Offer): Completion => ({ label, type: kind, ...(detail ? { detail } : {}), ...(info ? { info } : {}), boost: 1 });

/** For the ending of a path. `needs`: what `extension.json` says at that moment. */
export function languageOf(path: string, needs: () => ExtensionManifest['needs'] | null): Extension {
  const language = LANGUAGES[path.split('.').at(-1) ?? ''];
  if (!language) return lintGutter();
  const kit = kitOffers();
  const ours = ({ state, pos }: CompletionContext): CompletionResult | null => {
    const found = offersFor(state.sliceDoc(state.doc.lineAt(pos).from, pos), needs(), kit);
    return found && { from: pos - found.typed, options: found.offers.map(toCompletion), validFor: found.isText ? /^[\w/-]*$/ : /^[\w$]*$/ };
  };
  return [language, lintGutter(), autocompletion({ override: [ours, localCompletionSource, words], icons: false, maxRenderedOptions: 100 })];
}
