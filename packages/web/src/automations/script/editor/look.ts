import { syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';

type Highlighter = Parameters<typeof syntaxHighlighting>[0];
/** By the names of the grammar, the most exact one first. What isn't here has the colour of text. */
const CLASSES: Readonly<Record<string, string>> = {
  keyword: 'code-word', string: 'code-text', regexp: 'code-text', number: 'code-number', bool: 'code-number', null: 'code-number', comment: 'code-comment',
  propertyName: 'code-name', className: 'code-name', 'function(variableName)': 'code-name',
};
const highlighter: Highlighter = {
  style(tags) {
    for (const tag of tags) for (const one of tag.set) { const found = CLASSES[String(one)]; if (found) return found; }
    return null;
  },
};

const wave = { backgroundImage: 'none', textDecorationLine: 'underline', textDecorationStyle: 'wavy', textDecorationThickness: '1.5px', textUnderlineOffset: '3px', textDecorationSkipInk: 'none' };
const button = { minHeight: '1.75rem', padding: '0 var(--s2)', border: '1px solid var(--line-control)', borderRadius: 'var(--round)', background: 'var(--surface)', color: 'var(--ink)',
  font: 'inherit', cursor: 'pointer' };
/** Everything that the package draws, in our colours. They come from the page, so light and dark need no difference here. */
const theme = EditorView.theme({
  '&': { height: '100%', background: 'var(--surface)', color: 'var(--ink)', fontSize: 'var(--text-m)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-code)', lineHeight: '1.6' },
  '.cm-content': { padding: 'var(--s2) 0', caretColor: 'var(--ink)' },
  '.cm-cursor, .cm-dropCursor': { borderLeft: '2px solid var(--accent)' },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { background: 'var(--accent-soft)' },
  '.cm-gutters': { border: '0', background: 'var(--surface)', color: 'var(--ink-soft)' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '2rem', padding: '0 var(--s1)' },
  '.cm-activeLine': { background: 'color-mix(in srgb, var(--hover) 45%, transparent)' },
  '.cm-activeLineGutter': { background: 'transparent', color: 'var(--ink)' },
  '&.cm-focused .cm-matchingBracket': { background: 'var(--accent-soft)', outline: '1px solid var(--accent)' },
  '&.cm-focused .cm-nonmatchingBracket': { background: 'var(--danger-soft)' },
  '.cm-wrongLine, .cm-line.cm-wrongLine': { background: 'var(--danger-soft)', boxShadow: 'inset 3px 0 var(--danger)' },
  '.code-word': { color: 'var(--code-word)' }, '.code-text': { color: 'var(--code-text)' }, '.code-number': { color: 'var(--code-number)' }, '.code-name': { color: 'var(--code-name)' },
  '.code-comment': { color: 'var(--ink-soft)', fontStyle: 'italic' },

  '.cm-lintRange': { paddingBottom: '0' },
  '.cm-lintRange-error': { ...wave, textDecorationColor: 'var(--danger)' }, '.cm-lintRange-warning': { ...wave, textDecorationColor: 'var(--warn)' },
  '.cm-lintRange-info': { ...wave, textDecorationColor: 'var(--ink-soft)', textDecorationStyle: 'dotted' }, '.cm-lintRange-active': { background: 'var(--warn-soft)' },
  '.cm-gutter-lint': { width: '1rem' }, '.cm-gutter-lint .cm-gutterElement': { display: 'grid', justifyItems: 'center', alignItems: 'start', padding: '0.55em 0 0' },
  '.cm-lint-marker': { content: 'none', width: '0.5rem', height: '0.5rem', borderRadius: '50%', background: 'var(--ink-soft)' },
  '.cm-lint-marker-error': { background: 'var(--danger)' }, '.cm-lint-marker-warning': { background: 'var(--warn)', borderRadius: '1px' },
  '.cm-diagnostic': { margin: '0', padding: 'var(--s2) var(--s3)', borderLeft: '3px solid var(--ink-soft)', fontFamily: 'var(--font)' },
  '.cm-diagnostic-error': { borderLeftColor: 'var(--danger)' }, '.cm-diagnostic-warning': { borderLeftColor: 'var(--warn)' },
  '.cm-diagnosticAction': { ...button, margin: '0 0 0 var(--s2)' },

  '.cm-tooltip': { zIndex: '400', border: '1px solid var(--line-control)', borderRadius: 'var(--round)', background: 'var(--raised)', color: 'var(--ink)', boxShadow: 'var(--shadow)',
    overflow: 'hidden' },
  '.cm-tooltip.cm-tooltip-autocomplete': { overflow: 'visible' },
  '.cm-tooltip-hover': { maxWidth: 'min(30rem, 92vw)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { minWidth: 'min(16rem, 88vw)', maxWidth: 'min(32rem, 92vw)', maxHeight: '16rem', fontFamily: 'var(--font-code)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { display: 'flex', gap: 'var(--s4)', justifyContent: 'space-between', padding: 'var(--s1) var(--s2)', lineHeight: '1.4' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { background: 'var(--accent)', color: 'var(--on-accent)' },
  '.cm-completionLabel': { overflow: 'hidden', textOverflow: 'ellipsis' },
  '.cm-completionDetail': { marginLeft: '0', color: 'var(--ink-soft)', fontStyle: 'normal', fontFamily: 'var(--font)', overflow: 'hidden', textOverflow: 'ellipsis' },
  'li[aria-selected] .cm-completionDetail': { color: 'inherit' },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '700' },
  // On a small screen it would lie over the list.
  '.cm-completionInfo.cm-completionInfo-left-narrow, .cm-completionInfo.cm-completionInfo-right-narrow': { inset: '100% auto auto 0 !important', maxWidth: '92vw !important' },
  '.cm-tooltip.cm-completionInfo': { maxWidth: '20rem', padding: 'var(--s2) var(--s3)', fontFamily: 'var(--font)' },

  '.cm-panels': { zIndex: '300', background: 'var(--ground)', color: 'var(--ink)', fontFamily: 'var(--font)' },
  '.cm-panels-top': { borderBottom: '1px solid var(--line)' }, '.cm-panels-bottom': { borderTop: '1px solid var(--line)' },
  '.cm-panel.cm-search': { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--s1) var(--s2)', padding: 'var(--s2) 2.5rem var(--s2) var(--s3)' },
  '.cm-panel.cm-search br': { display: 'none' },
  '.cm-panel.cm-search label': { display: 'inline-flex', alignItems: 'center', margin: '0', fontSize: 'var(--text-s)' },
  '.cm-textfield': { minHeight: '1.75rem', margin: '0', padding: '0 var(--s2)', border: '1px solid var(--line-control)', borderRadius: 'var(--round)', background: 'var(--surface)',
    color: 'var(--ink)', font: 'inherit' },
  '.cm-panel.cm-search input, .cm-panel.cm-search button': { margin: '0' },
  '.cm-button': { ...button, backgroundImage: 'none' }, '.cm-button:active': { backgroundImage: 'none', background: 'var(--hover)' },
  '.cm-panel [name=close], .cm-panel.cm-search [name=close], .cm-panel.cm-panel-lint [name=close]': {
    top: 'var(--s2)', right: 'var(--s2)', width: '1.75rem', height: '1.75rem', borderRadius: 'var(--round)', color: 'inherit', cursor: 'pointer', fontSize: '1rem',
  },
  '.cm-panel.cm-panel-lint ul': { maxHeight: '11rem', margin: '0', paddingRight: '2.5rem', listStyle: 'none' },
  '.cm-panel.cm-panel-lint ul [aria-selected], .cm-panel.cm-panel-lint ul:focus [aria-selected]': { background: 'var(--accent-soft)', color: 'var(--accent-ink)' },
  '.cm-searchMatch': { background: 'var(--warn-soft)', outline: '1px solid var(--warn)' }, '.cm-searchMatch-selected': { background: 'var(--accent-soft)', outline: '2px solid var(--accent)' },
  '.cm-selectionMatch': { background: 'var(--accent-soft)' },
  '.cm-specialChar': { color: 'var(--danger)' }, '.cm-snippetField': { background: 'var(--hover)' }, '.cm-snippetFieldPosition': { borderLeftColor: 'var(--ink-soft)' },
  ':focus-visible': { outline: '2px solid var(--accent)', outlineOffset: '1px' },
  '.cm-content:focus-visible': { outline: 'none' },
});
export const look = [theme, syntaxHighlighting(highlighter)];
