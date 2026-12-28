import type { Expression } from '@sharetable/shared';
import { isPill, joined } from './pieces.ts';
import type { Piece } from './pieces.ts';
import type { PillName } from './pillNames.ts';
import { pillText } from './pillNames.ts';

/** Without a letter beside it, a browser can't put the cursor before or behind a pill. It is never part of the value. */
const BLANK = '\u200B';
const clean = (text: string): string => text.replaceAll(BLANK, '');

/** What each pill on the screen stands for. The element itself only carries a number. */
export class Pills {
  readonly #known = new Map<string, Expression>();
  #last = 0;
  expression(element: Element): Expression | undefined { return this.#known.get(element.getAttribute('data-pill') ?? ''); }
  make(expression: Expression, name: PillName, styles: { pill: string; broken: string; from: string }): HTMLElement {
    const id = String(++this.#last);
    this.#known.set(id, expression);
    const pill = document.createElement('span');
    pill.setAttribute('data-pill', id);
    pill.contentEditable = 'false';
    pill.tabIndex = 0;
    pill.setAttribute('role', 'button');
    pill.setAttribute('aria-haspopup', 'menu');
    pill.setAttribute('aria-label', `${pillText(name)}${name.problem ? `. ${name.problem}` : ''}`);
    pill.title = name.problem ?? pillText(name);
    pill.className = name.problem ? `${styles.pill} ${styles.broken}` : styles.pill;
    if (name.from) { const from = document.createElement('i'); from.className = styles.from; from.textContent = name.from; pill.append(from); }
    pill.append([name.name, ...name.signs].join(' · '));
    return pill;
  }
}
/** Text only ever goes in as text, never as HTML. */
export function fill(field: HTMLElement, pieces: readonly Piece[], pillFor: (expression: Expression) => HTMLElement): void {
  field.replaceChildren(...pieces.flatMap((piece): (Node | string)[] => (isPill(piece) ? [BLANK, pillFor(piece), BLANK] : [piece])), ...endOf(pieces));
}
/** The names on the pills can have changed with the steps around. The elements and the text beside them stay, because the cursor is somewhere in them. */
export function rename(field: HTMLElement, pills: Pills, pillFor: (expression: Expression) => HTMLElement): void {
  for (const pill of field.querySelectorAll<HTMLElement>('[data-pill]')) {
    const expression = pills.expression(pill);
    if (!expression) continue;
    const next = pillFor(expression);
    pill.className = next.className; pill.title = next.title;
    pill.setAttribute('aria-label', next.getAttribute('aria-label') ?? '');
    pill.replaceChildren(...next.childNodes);
  }
}
/** A line break at the very end only shows if something follows. */
const endOf = (pieces: readonly Piece[]): string[] => { const last = pieces.at(-1); return typeof last === 'string' && last.endsWith('\n') ? [BLANK] : []; };
export function read(place: Node, pills: Pills): Piece[] {
  const pieces = [...place.childNodes].flatMap((node): Piece[] => {
    if (node.nodeType === Node.TEXT_NODE) return [clean(node.textContent ?? '')];
    if (!(node instanceof Element)) return [];
    if (node.hasAttribute('data-pill')) { const expression = pills.expression(node); return expression ? [expression] : []; }
    if (node.tagName === 'BR') return ['\n'];
    // Some browsers put each line into an element of its own.
    return node.tagName === 'DIV' && node.previousSibling ? ['\n', ...read(node, pills)] : read(node, pills);
  });
  return joined(pieces);
}
/** Where the cursor is, if it is in this field. */
export function rangeIn(field: HTMLElement): Range | null {
  const selection = getSelection();
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  return range && field.contains(range.commonAncestorContainer) ? range : null;
}
/** Puts something in the place of what is selected, with the cursor behind it. */
export function insertAt(field: HTMLElement, range: Range | null, nodes: readonly Node[]): void {
  const place = range && field.contains(range.commonAncestorContainer) ? range : document.createRange();
  if (place !== range) { place.selectNodeContents(field); place.collapse(false); }
  place.deleteContents();
  const all = document.createDocumentFragment();
  all.append(...nodes);
  const last = all.lastChild;
  place.insertNode(all);
  if (!last) return;
  const after = document.createRange();
  if (last.nodeType === Node.TEXT_NODE) after.setStart(last, last.textContent?.length ?? 0); else after.setStartAfter(last);
  const selection = getSelection();
  selection?.removeAllRanges();
  selection?.addRange(after);
}
export const pillNodes = (pill: HTMLElement): Node[] => [document.createTextNode(BLANK), pill, document.createTextNode(BLANK)];
export const lineBreak = (): Node => document.createTextNode(`\n${BLANK}`);
/** Goes over the blanks that nobody sees, so that one key press is one step. */
export function skipBlank(by: 1 | -1): void {
  const selection = getSelection();
  for (let tries = 0; selection?.isCollapsed && tries < 3; tries += 1) {
    const { focusNode: node, focusOffset: at } = selection;
    if (node?.nodeType !== Node.TEXT_NODE) return;
    const next = by === 1 ? at : at - 1;
    if (node.textContent?.[next] !== BLANK) return;
    selection.collapse(node, at + by);
  }
}
