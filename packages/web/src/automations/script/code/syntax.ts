import { t } from '@sharetable/shared';
import type { Problem } from './problems.ts';
import { everyChild, insideOf, isFunction } from './nodes.ts';
import type { Node, Tree } from './nodes.ts';

const CLOSES: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
/** The first place where the grammar breaks, in words. Only one: what follows it is mostly its echo. */
export function brokenAt(tree: Tree, code: string): Problem | null {
  let first: Node | null = null;
  tree.iterate({ enter: (cursor) => { if (first === null && cursor.type.isError) first = cursor.node; return first === null; } });
  return first && describe(first, code);
}
function describe(error: Node, code: string): Problem {
  const { parent, from, to } = error;
  // An unfinished text ends with its line, and the error can stand in it or after it.
  const text = [parent, error.prevSibling].find((one) => one && /^(Template)?String$/.test(one.name) && !insideOf(code, one).isClosed);
  if (text) return { from: text.from, to: insideOf(code, text).to, level: 'error', text: t('This text has no closing {sign}', { sign: code[text.from] ?? '' }) };
  const [sign = ''] = code.slice(from, to);
  if (Object.values(CLOSES).includes(sign)) return { from, to: from + 1, level: 'error', text: t('This {sign} closes nothing', { sign }) };
  const children = parent ? everyChild(parent) : [];
  const open = children.find(({ name }) => name in CLOSES);
  if (open && !children.some(({ name }) => name === CLOSES[open.name])) return { from: open.from, to: open.to, level: 'error', text: t('This {sign} is never closed', { sign: open.name }) };
  if (to > from) { const end = Math.min(to, from + 40);
    return { from, to: end, level: 'error', text: t('This doesn\'t fit here. Something before it may be missing, such as a comma, a bracket or a quote') }; }
  const before = code.slice(0, from).trimEnd().length;
  return { from: Math.max(0, before - 1), to: Math.max(1, before), level: 'error', text: t('Something is missing after this') };
}
/** `await` inside of a function that isn't `async`: the language refuses the whole script then. */
export function isWrongAwait(node: Node): boolean {
  for (let at = node.parent; at; at = at.parent) {
    if (isFunction(at) || at.name === 'MethodDeclaration') return at.getChild('async') === null;
  }
  return false;
}
