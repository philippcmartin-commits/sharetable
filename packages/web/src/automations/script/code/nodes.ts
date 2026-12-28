import { javascriptLanguage } from '@codemirror/lang-javascript';
import type { syntaxTree } from '@codemirror/language';

export type Tree = ReturnType<typeof syntaxTree>;
export type Node = Tree['topNode'];
export const treeOf = (code: string): Tree => javascriptLanguage.parser.parse(code);

/** Signs and words of the grammar, which carry no value of their own. */
const SIGNS: ReadonlySet<string> = new Set(['Equals', 'Arrow', 'Spread', 'LogicOp', 'CompareOp', 'ArithOp', 'BitOp', 'UpdateOp', 'LineComment', 'BlockComment', 'TypeAnnotation']);
const isPart = ({ name }: Node): boolean => /^[A-Z]/.test(name) && !SIGNS.has(name);
export function everyChild(node: Node): Node[] {
  const all: Node[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) all.push(child);
  return all;
}
/** Everything inside that has a value, without commas, brackets and comments. */
export const partsOf = (node: Node): Node[] => everyChild(node).filter(isPart);
export const firstPart = (node: Node): Node | null => partsOf(node)[0] ?? null;
export function partAfter(node: Node | null): Node | null {
  let next = node?.nextSibling ?? null;
  while (next && !isPart(next)) next = next.nextSibling;
  return next;
}
export const isFunction = ({ name }: Node): boolean => name === 'ArrowFunction' || name === 'FunctionExpression' || name === 'FunctionDeclaration';
export const argumentsOf = (call: Node): Node[] => { const list = call.getChild('ArgList'); return list ? partsOf(list) : []; };

export const textOf = (code: string, { from, to }: Pick<Node, 'from' | 'to'>): string => code.slice(from, to);
/** Without its quotes. An unfinished one goes to the end of its line. */
export function insideOf(code: string, node: Node): { from: number; to: number; quote: string; isClosed: boolean } {
  const quote = code[node.from] ?? '\'';
  const isClosed = node.to - node.from > 1 && code[node.to - 1] === quote && node.lastChild?.name !== '⚠';
  let to = isClosed ? node.to - 1 : node.to;
  while (!isClosed && to > node.from + 1 && /[\r\n]/.test(code[to - 1] ?? '')) to -= 1;
  return { from: node.from + 1, to, quote, isClosed };
}
const ESCAPES: Readonly<Record<string, string>> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
/** The text of a string that is written out. null: not a string, or with something to fill in. */
export function wordOf(code: string, node: Node | null): string | null {
  if (node?.name !== 'String' && node?.name !== 'TemplateString') return null;
  if (node.getChild('Interpolation')) return null;
  const { from, to } = insideOf(code, node);
  return code.slice(from, to).replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|(\r?\n)|(.))/giu,
    (_, wide?: string, four?: string, two?: string, line?: string, sign?: string) => {
      const point = Number.parseInt(wide ?? four ?? two ?? '', 16);
      if (Number.isFinite(point)) return point <= 0x10ffff ? String.fromCodePoint(point) : '';
      return line === undefined ? ESCAPES[sign ?? ''] ?? sign ?? '' : '';
    });
}
/** The name of a property, written with or without quotes. null: worked out while it runs. */
export function keyOf(code: string, property: Node): string | null {
  const key = property.firstChild;
  if (!key || key.name === '[' || key.name === 'Spread') return null;
  return wordOf(code, key) ?? (/^Property(Definition|Name)$/.test(key.name) || key.name === 'VariableDefinition' ? textOf(code, key) : null);
}
/** What stands after the colon. null: `{ name }`, or nothing yet. */
export const valueOfProperty = (property: Node): Node | null => partAfter(property.getChild(':'));
