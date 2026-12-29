import { parseSync } from 'oxc-parser';

/** A text that needs a translation, and what a check has to say about a file. */
export interface Found { text: string; one: string | null; line: number }
interface Texts { found: Found[]; problems: { line: number; what: string }[] }
/** `isLate`: this code is loaded before anybody knows the language, so a text at the top of a file would be English for good. `keeps`: messages in schemas are translated where they are sent. */
interface Kind { isLate: boolean; keepsMessages: boolean }
type Node = { type: string; start: number; end: number } & Record<string, unknown>;

/** Where the text stands in the call: for one, for many, and its values. */
const TELLING: Readonly<Record<string, { one: number | null; text: number; values: number }>> = {
  t: { one: null, text: 0, values: 1 }, phrase: { one: null, text: 0, values: 1 }, tCount: { one: 1, text: 2, values: 3 }, phraseCount: { one: 1, text: 2, values: 3 },
};
const SHOWN = new Set(['label', 'title', 'placeholder', 'hint', 'alt', 'aria-label', 'aria-description', 'aria-roledescription']);
const AS_IT_IS = new Set(['code', 'kbd', 'pre']);
/** Names of keys, which the browser gives like this. */
const KEYS = new Set(['Enter', 'Escape', 'Tab', 'Home', 'End', 'Delete', 'Backspace', 'Insert', 'Shift', 'Control', 'Alt', 'Meta']);
const SQL = /^\s*(?:SELECT|INSERT|UPDATE|DELETE|WITH|CREATE|ALTER|DROP|PRAGMA|BEGIN|WHERE|FROM|AND|JOIN|ORDER|GROUP)\b/;
/** "App.tsx" is a name in every language. */
const FILE = /^[\w./-]+\.\w{1,5}$/;
/** "IF(condition, then, else)" is written like this in every language. */
const FORMULA = /^[A-Z][A-Z_]+\(/;
/** On the line itself or the one above: this isn't for people, or it stays as it is in every language. */
const EXCEPTION = /(?:\/\/|\/\*).*\bno text\b/;

export const placesIn = (text: string): string[] => [...new Set([...text.matchAll(/\{(\w+)\}|<(\w+)>/g)].map((match) => match[1] ?? `<${match[2]}>`))].sort();

/** The program alone, or in the name of a file. */
const NAME = /^Toastable(?: [\w.]+)?$/;

/** "A form", "the order": two words are a text if they begin like one. */
const SHORT = /^(?:A|An|a|an|the|no|not|your) \p{L}{2,}/u;
function looksLikeText(text: string): boolean {
  const plain = text.trim();
  if (KEYS.has(plain) || SQL.test(plain) || FILE.test(plain) || FORMULA.test(plain) || NAME.test(plain)) return false;
  return SHORT.test(plain) || /^[“"(]?\p{Lu}[\p{Ll}'’]+(?:[\s,.:;!?…)].*)?$/su.test(plain) || /\p{Ll}[,’']? \p{Ll}+[,’']? \p{Ll}/u.test(plain);
}
/** Between two values, also a single word is a text: "{a} and {b}". */
const looksLikePieces = (parts: readonly string[]): boolean => looksLikeText(parts.join('…')) || parts.some((part) => /\s\p{Ll}{2,}(?:\s|$)|(?:^|\s)\p{Ll}{2,}\s/u.test(part) && !SQL.test(parts.join('')));

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';
const children = (node: Node): [string, Node][] => Object.entries(node).flatMap(([key, value]) => (Array.isArray(value) ? value : [value]).filter(isNode).map((one): [string, Node] => [key, one]));
const nameOf = (node: unknown): string | null => (isNode(node) && (node.type === 'Identifier' || node.type === 'JSXIdentifier') ? String(node['name']) : null);
const plainText = (node: unknown): string | null => {
  if (!isNode(node)) return null;
  if (node.type === 'Literal' && typeof node['value'] === 'string') return node['value'];
  if (node.type === 'TemplateLiteral' && (node['expressions'] as Node[]).length === 0) return cooked(node)[0] ?? null;
  if (node.type === 'JSXExpressionContainer' || node.type === 'ParenthesizedExpression') return plainText(node['expression']);
  return null;
};
const cooked = (node: Node): string[] => (node['quasis'] as { value: { cooked: string } }[]).map(({ value }) => value.cooked);

export function textsIn(file: string, source: string, { isLate, keepsMessages }: Kind): Texts {
  const { program, errors } = parseSync(file, source);
  if (errors.length > 0) throw new Error(`${file} could not be read: ${errors[0]?.message}`);
  const starts = [0, ...[...source.matchAll(/\n/g)].map(({ index }) => index + 1)];
  const lineOf = (at: number): number => starts.findLastIndex((start) => start <= at) + 1;
  const lines = source.split('\n');
  const isException = (line: number): boolean => [lines[line - 1], lines[line - 2]].some((one, back) => one !== undefined && EXCEPTION.test(one) && (back === 0 || /^\s*(?:\/\/|\/\*|\{\/\*)/.test(one)));
  const texts: Texts = { found: [], problems: [] };
  const problem = (node: Node, what: string): void => { const line = lineOf(node.start); if (!isException(line)) texts.problems.push({ line, what }); };

  /** The texts that an argument can be. `a ? 'x' : 'y'` is two. */
  const choices = (node: unknown): string[] | null => {
    if (isNode(node) && node.type === 'ConditionalExpression') { const both = [choices(node['consequent']), choices(node['alternate'])]; return both.every((one) => one !== null) ? both.flat() as string[] : null; }
    const text = plainText(node);
    return text === null ? null : [text];
  };
  const add = (node: Node, text: unknown, one: unknown, given: readonly string[] | null): void => {
    const [all, single] = [choices(text), one === null ? null : plainText(one)];
    if (!all || (one !== null && single === null)) { problem(node, 'The text itself has to stand here, so that its translations can be found. Keep what is chosen elsewhere with phrase(…) and show it with spoken(…)'); return; }
    for (const each of all) {
      const missing = given && [...placesIn(each), ...placesIn(single ?? '')].filter((place) => !given.includes(place));
      // The number of a tCount only chooses the form if the text doesn't show it.
      const extra = given?.filter((name) => !name.startsWith('<') && !(one !== null && name === 'count') && ![...all, single ?? ''].some((other) => placesIn(other).some((place) => place === name || place === `<${name}>`)));
      if (missing && missing.length > 0) problem(node, `“${each}” has no value for ${missing.join(', ')}`);
      if (extra && extra.length > 0) problem(node, `“${each}” has no place for ${extra.join(', ')}`);
      texts.found.push({ text: each, one: single, line: lineOf(node.start) });
    }
  };
  /** null: it can't be seen here which ones there are. */
  const namesIn = (values: unknown): string[] | null => {
    if (!isNode(values) || values.type !== 'ObjectExpression') return null;
    const properties = values['properties'] as Node[];
    return properties.some(({ type }) => type !== 'Property') ? null : properties.map((one) => nameOf(one['key']) ?? plainText(one['key']) ?? '');
  };

  const walk = (node: Node, depth: number, isShown: boolean): void => {
    if (node.type.startsWith('TS') && !['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'].includes(node.type)) return;
    switch (node.type) {
      case 'ImportDeclaration': case 'ExportAllDeclaration': case 'ImportExpression': return;
      case 'CallExpression': case 'NewExpression': {
        const [callee, args] = [nameOf(node['callee']), node['arguments'] as Node[]];
        const telling = callee && node.type === 'CallExpression' && Object.hasOwn(TELLING, callee) ? TELLING[callee] : undefined;
        if (telling) {
          if (isLate && depth === 0 && callee?.startsWith('t')) problem(node, 'At the top of a file nobody knows the language yet. Say it inside a function, or keep it with phrase(…)');
          const values = args[telling.values];
          add(node, args[telling.text], telling.one === null ? null : args[telling.one], values === undefined ? (telling.one === null ? null : ['count']) : namesIn(values)?.concat(telling.one === null ? [] : ['count']) ?? null);
          for (const [at, one] of args.entries()) if (at !== telling.text && at !== telling.one) walk(one, depth, false);
          return;
        }
        if (callee === 'AppError') {
          // `message ?? 'This is not valid'`: the text of somebody else, or this one.
          const own = args[1]?.type === 'LogicalExpression' ? args[1]['right'] as Node : args[1];
          if (own && choices(own)) add(node, own, null, null); else if (own) walk(own, depth, false);
          for (const one of args.slice(2)) walk(one, depth, false);
          return;
        }
        // For whoever reads the log.
        // Most of these nobody reads. One that somebody does has a `t` in it.
        if (node.type === 'NewExpression' && callee?.endsWith('Error') && callee !== 'ApiError') { for (const one of args) if (Object.hasOwn(TELLING, nameOf(one['callee']) ?? '')) walk(one, depth, false); return; }
        break;
      }
      case 'BinaryExpression': if (['===', '!==', '==', '!=', 'in'].includes(String(node['operator']))) { for (const [, one] of children(node)) if (plainText(one) === null) walk(one, depth, false); return; } break;
      case 'SwitchCase': for (const one of node['consequent'] as Node[]) walk(one, depth, false); return;
      case 'Property': {
        const text = keepsMessages && nameOf(node['key']) === 'message' ? plainText(node['value']) : null;
        if (text !== null) { add(node, node['value'], null, null); return; }
        // The name of a key is a text if it stands on a button.
        if (isNode(node['value'])) walk(node['value'], depth, KEYS.has(plainText(node['value']) ?? '') && SHOWN.has(nameOf(node['key']) ?? ''));
        return;
      }
      case 'JSXElement': {
        const opening = node['openingElement'] as Node;
        const name = nameOf(opening['name']);
        const attributes = (opening['attributes'] as Node[]).filter(({ type }) => type === 'JSXAttribute');
        if (name === 'Say') {
          const at = (wanted: string): unknown => attributes.find((one) => nameOf(one['name']) === wanted)?.['value'] ?? null;
          const given = attributes.map((one) => nameOf(one['name']) ?? '').filter((one) => !['text', 'one', 'key'].includes(one));
          add(node, at('text'), at('one'), [...given, ...given.map((one) => `<${one}>`)]);
          for (const one of attributes) if (!['text', 'one'].includes(nameOf(one['name']) ?? '')) for (const [, child] of children(one)) walk(child, depth, false);
          return;
        }
        for (const [, one] of children(opening)) walk(one, depth, false);
        if (!AS_IT_IS.has(name ?? '')) for (const one of node['children'] as Node[]) walk(one, depth, true);
        else for (const one of node['children'] as Node[]) if (one.type !== 'JSXText') walk(one, depth, false);
        return;
      }
      case 'JSXAttribute': {
        const name = node['name'] as Node;
        const attribute = name.type === 'JSXIdentifier' ? String(name['name']) : '';
        if (isNode(node['value'])) walk(node['value'], depth, SHOWN.has(attribute));
        return;
      }
      case 'JSXText': if (/\p{L}{2}/u.test(String(node['value']))) problem({ ...node, start: node.start + (/^\s*/.exec(String(node['value']))?.[0].length ?? 0) }, `“${String(node['value']).trim()}” is not translated: t('…')`); return;
      case 'Literal': {
        const { value } = node as { value?: unknown };
        if (typeof value === 'string' && (isShown ? /\p{L}{2}/u.test(value) : looksLikeText(value))) problem(node, `“${value}” is not translated: t('…'), or a comment “no text” if nobody reads it`);
        return;
      }
      case 'TemplateLiteral': {
        const parts = cooked(node);
        if (isShown ? parts.some((part) => /\p{L}{2}/u.test(part)) : looksLikePieces(parts)) problem(node, `“${parts.join('…')}” is not translated: t('… {name} …', { name }), or a comment “no text” if nobody reads it`);
        for (const one of node['expressions'] as Node[]) walk(one, depth, false);
        return;
      }
      case 'TaggedTemplateExpression': return;
    }
    const isFunction = ['ArrowFunctionExpression', 'FunctionDeclaration', 'FunctionExpression', 'PropertyDefinition'].includes(node.type);
    // What a condition chooses is shown where the condition stands.
    const passes = ['ConditionalExpression', 'LogicalExpression', 'JSXExpressionContainer', 'JSXFragment', 'ParenthesizedExpression'].includes(node.type);
    for (const [key, one] of children(node)) walk(one, depth + (isFunction ? 1 : 0), isShown && passes && key !== 'test');
  };
  walk(program as unknown as Node, 0, false);
  return texts;
}
