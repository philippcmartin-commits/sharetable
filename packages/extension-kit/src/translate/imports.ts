import { posix } from 'node:path';
import shadowed from 'sucrase/dist/identifyShadowedGlobals.js';
import { parse } from 'sucrase/dist/parser/index.js';
import { BUILT_IN, FORMER_API } from '../builtIn.ts';
import { Mistake, lineAt } from './problems.ts';

const ENDINGS = ['', '.tsx', '.ts', '.jsx', '.js', '.json', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];

interface Asked { name: string; line: number }
/** Every `require('…')` in the code that sucrase made of a file. One inside a function that has its own `require` belongs to a library that was bundled before. */
export function importsIn(code: string): Asked[] {
  const { tokens, scopes } = parse(code, false, false, false);
  // The old kind of module, whose default is a property for Node and is unpacked when the program is put together.
  const mark = typeof shadowed === 'function' ? shadowed : shadowed.default;
  // Of the whole processor it only asks for the tokens and their names.
  mark({ tokens, identifierNameForToken: ({ start, end }) => code.slice(start, end) }, scopes, new Set(['require']));
  const textOf = (index: number): string => { const token = tokens[index]; return token ? code.slice(token.start, token.end) : ''; };
  return tokens.flatMap((token, index) => {
    if (token.shadowsGlobal || code.slice(token.start, token.end) !== 'require' || textOf(index + 1) !== '(' || /^\??\.$/.test(textOf(index - 1))) return [];
    const plain = /^(['"])([^'"\\\n]*)\1$/.exec(textOf(index + 2))?.[2];
    // Something worked out at run time only fails there, because a library may try it on purpose.
    return plain === undefined || textOf(index + 3) !== ')' ? [] : [{ name: plain, line: lineAt(code, token.start) }];
  });
}

/** The path of the file that is meant, or one of `BUILT_IN`. */
export function resolveImport(from: string, { name, line }: Asked, paths: ReadonlySet<string>): string {
  if (name === FORMER_API) return '@toastable/extension';
  if ((BUILT_IN as readonly string[]).includes(name)) return name;
  if (!name.startsWith('.')) throw new Mistake(from, line, `"${name.slice(0, 200)}" is not there. An extension can import its own files, react and @toastable/extension. Put a library in as a file that is bundled already.`);
  const plain = posix.join(posix.dirname(from), name);
  if (plain.startsWith('..')) throw new Mistake(from, line, `"${name.slice(0, 200)}" is outside of the extension`);
  // Also `./list.js` for `list.ts`, as TypeScript has it.
  const wanted = [...ENDINGS.map((ending) => plain + ending), ...(plain.endsWith('.js') ? [plain.replace(/js$/, 'ts'), plain.replace(/js$/, 'tsx')] : [])];
  const found = wanted.find((path) => paths.has(path));
  if (found === undefined) throw new Mistake(from, line, `There is no file "${name.slice(0, 200)}"`);
  return found;
}
