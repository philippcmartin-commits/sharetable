import { posix } from 'node:path';
import { projectFiles, readProject } from '../files.ts';

interface Export { name: string; line: number; /** The first line of it, without its body. */ says: string }
export interface CodeFile { path: string; text: string; exports: Export[]; /** Names that it takes from elsewhere, and from which file if that is known. */ takes: Map<string, string | null>; /** What the nearest guide says about it. */ guide: string }
interface Page { path: string; text: string }
export interface Project { code: CodeFile[]; pages: Page[] }

const EXPORT = /^export (?:default )?(?:declare )?(?:async )?(?:abstract )?(?:const|let|function\*?|class|interface|type|enum) ([A-Za-z_$][\w$]*)/;
const LONGEST = 170;
export const short = (text: string, most = LONGEST): string => (text.length > most ? `${text.slice(0, most - 1)}…` : text);

export function exportsOf(text: string): Export[] {
  return text.split('\n').flatMap((line, index) => {
    const name = EXPORT.exec(line)?.[1];
    return name ? [{ name, line: index + 1, says: short(line.replace(/^export (default )?/, '').replace(/\s*(=>)?\s*\{?\s*$/, '')) }] : [];
  });
}
/** The names behind `import { … }` and `export { … } from`. A package of ours leads to its index, which says nothing about the file: null. */
export function takesOf(path: string, text: string): Map<string, string | null> {
  const takes = new Map<string, string | null>();
  for (const [, given = '', from = ''] of text.matchAll(/^(?:import|export)\s+(?:type\s+)?([^;'"]*?)\s+from\s+'([^']+)'/gm)) {
    const file = from.startsWith('.') ? posix.join(posix.dirname(path), from) : null;
    const names = given.replace(/[{}]/g, ',').split(',').map((one) => one.replace(/^\s*type\s+/, '').split(/\s+as\s+/)[0]?.trim() ?? '').filter((one) => /^[\w$]+$/.test(one));
    for (const name of names) takes.set(name, file);
  }
  for (const [, from = ''] of text.matchAll(/import\('(\.[^']+)'\)/g)) takes.set(posix.basename(from).replace(/\.\w+$/, ''), posix.join(posix.dirname(path), from));
  return takes;
}
/** The line of a guide that names the file. In a table or a list that is one line; a longer text gives the sentence. */
function lineAbout(guide: string, file: string): string {
  const line = guide.split('\n').find((one) => one.includes(`\`${file}\``)) ?? guide.split('\n').find((one) => new RegExp(`[\`/]${file.replaceAll('.', '\\.')}\``).test(one));
  if (!line) return '';
  const from = line.indexOf(file);
  // A list that names several files says about each what stands behind it.
  const rest = line.slice(from + file.length).replace(/^`?\s*[|:,]?\s*/, '');
  return short(rest.replace(/\s*\|\s*$/, '').trim());
}
export function readAll(): Project {
  const files = projectFiles();
  const pages = files.filter((path) => path.endsWith('.md') && !/^(PROGRESS|REPORT|CHANGELOG)\b/.test(path)).map((path) => ({ path, text: readProject(path) }));
  const guides = new Map(pages.filter(({ path }) => path.endsWith('README.md')).map(({ path, text }) => [posix.dirname(path), text]));
  const code = files.filter((path) => /\.(ts|tsx|mjs|cs)$/.test(path)).map((path): CodeFile => {
    const text = readProject(path);
    const folder = posix.dirname(path);
    const guide = [folder, posix.dirname(folder), posix.dirname(posix.dirname(folder))].map((one) => lineAbout(guides.get(one) ?? '', posix.basename(path))).find((one) => one !== '') ?? '';
    return { path, text, exports: exportsOf(text), takes: takesOf(path, text), guide };
  });
  return { code, pages };
}
export const isTest = (path: string): boolean => /\/test\/|\.test\.|^tools\/browser\//.test(path);
