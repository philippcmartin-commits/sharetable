import { readFileSync } from 'node:fs';
import type { ExtensionFile } from '@sharetable/shared';
import { compile } from 'tailwindcss';
import { tailwindFile } from '../ownFiles.ts';
import { classNamesIn } from './classNames.ts';
import { Mistake, lineAt } from './problems.ts';
import type { Problem } from './problems.ts';

const LARGEST = 5_000_000;
/** Dark is what the app says, not what the computer says. An author who writes this line again changes it for the own classes. */
const DARK = '@custom-variant dark (&:where(.dark, .dark *));';
const WHOLE = '@import "tailwindcss";';
/** Rules that load something. Comments are taken out before, with their lines kept. */
const REFUSED: readonly [RegExp, string][] = [
  [/@(?:plugin|config)\b/gi, 'Plugins and settings of Tailwind that are programs are not possible here. Use @theme, @utility and @custom-variant.'],
  [/@import\s+(?!["']tailwindcss["']\s*[;a-z])[^;]*/gi, 'Only @import "tailwindcss" is possible. All .css files of the extension are put together by themselves.'],
  [/@(?:source\s+(?!inline\b|not\s+inline\b)|reference\b)/gi, 'Only @source inline("…") is possible. The code of the extension is looked at by itself.'],
  [/url\(\s*["']?\s*(?!data:|blob:|#|["')\s])[^)]*\)/gi, 'An extension can not load anything from the network. Put pictures and fonts in as url(data:…).'],
];
const withoutComments = (text: string): string => text.replace(/\/\*[^]*?(?:\*\/|$)/g, (comment) => comment.replace(/[^\n]/g, ' '));

export async function stylesOf(files: readonly ExtensionFile[]): Promise<{ css: string } | { problems: Problem[] }> {
  const sheets = files.filter((file) => file.path.endsWith('.css')).sort((a, b) => (a.path < b.path ? -1 : 1)).map((file) => ({ path: file.path, text: withoutComments(file.text) }));
  const problems = sheets.flatMap(({ path, text }) => REFUSED.flatMap(([pattern, why]) => [...text.matchAll(pattern)].slice(0, 10).map((found) => ({ file: path, line: lineAt(text, found.index), text: why }))));
  if (problems.length > 0) return { problems };

  const isAsked = sheets.some(({ text }) => /@import\s+["']tailwindcss["']/i.test(text));
  const front = `${isAsked ? '' : WHOLE}${DARK}\n`;
  const all = front + sheets.map((sheet) => sheet.text).join('\n');
  try {
    const { build } = await compile(all, {
      loadStylesheet: async (id, base) => {
        if (id !== 'tailwindcss') throw new Error(`"${id.slice(0, 100)}" can not be imported`);
        return { path: id, base, content: readFileSync(tailwindFile(), 'utf8') };
      },
      loadModule: async (id) => { throw new Error(`"${id.slice(0, 100)}" is a program and can not be used here`); },
    });
    const css = build(classNamesIn(files.filter((file) => /\.[jt]sx?$/.test(file.path)).map((file) => file.text)));
    if (css.length > LARGEST) return { problems: [{ file: '', line: 0, text: `The styles have more than ${LARGEST / 1_000_000} MB` }] };
    // The frame never reads it as HTML. In case somebody else does, `<\/` means the same in a style sheet and ends nothing.
    return { css: css.replace(/<(?=\/|!--)/g, '<\\') };
  } catch (error) {
    if (error instanceof RangeError) throw new Mistake('', 0, 'The styles are nested too deeply');
    return { problems: [placeOf(error, all, front, sheets)] };
  }
}
/** Tailwind seldom says where. Then the name it complains about is looked for. */
function placeOf(error: unknown, all: string, front: string, sheets: readonly ExtensionFile[]): Problem {
  const text = error instanceof Error ? error.message.trim() : 'The styles can not be read';
  const loc = (error as { loc?: unknown }).loc;
  const [, start] = Array.isArray(loc) ? loc as unknown[] : [];
  const named = [...text.matchAll(/`([^`]+)`| at (\S.*)$/g)].map((found) => all.indexOf(found[1] ?? found[2] ?? '', front.length)).find((at) => at >= 0);
  let at = (typeof start === 'number' ? start : named ?? -1) - front.length;
  if (at >= 0) for (const sheet of sheets) { if (at <= sheet.text.length) return { file: sheet.path, line: lineAt(sheet.text, at), text }; at -= sheet.text.length + 1; }
  return { file: sheets.length === 1 ? sheets[0]?.path ?? '' : '', line: 0, text };
}
