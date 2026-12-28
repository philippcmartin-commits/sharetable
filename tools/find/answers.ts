import { posix } from 'node:path';
import { isTest, short } from './project.ts';
import type { CodeFile, Project } from './project.ts';

const MOST_FILES = 12;
const MOST_USERS = 15;
const some = (all: readonly string[], most: number): string[] => (all.length > most ? [...all.slice(0, most), `  … and ${all.length - most} more`] : [...all]);
const size = ({ text }: CodeFile): string => `${text.split('\n').length} lines`;

/** Who takes this name. One that comes by the index of a package can only be told by its name. */
const usersOf = ({ code }: Project, name: string, home: string): CodeFile[] => code.filter((file) => file.path !== home && file.takes.has(name) && [null, home].includes(file.takes.get(name) ?? null));

/** What others can call in the same file and uses this name: the way it is reached that no import shows. */
function besides({ exports, text }: CodeFile, name: string): string[] {
  // Comments name functions too. What stands after `//` in an address isn't one.
  const lines = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/[^\n]*/g, '$1').split('\n');
  return exports.flatMap((one, index) => {
    const body = lines.slice(one.line - 1, (exports[index + 1]?.line ?? lines.length + 1) - 1).join('\n');
    return one.name !== name && new RegExp(`(?<![\\w$.])${name.replaceAll('$', '\\$')}(?![\\w$])`).test(body) ? [`${one.name}:${one.line}`] : [];
  });
}

export function aboutName(project: Project, name: string): string[] {
  return project.code.flatMap((file) => file.exports.filter((one) => one.name === name).map((one) => ({ file, one }))).flatMap(({ file, one }) => {
    const users = usersOf(project, name, file.path);
    const above = file.text.split('\n')[one.line - 2]?.trim() ?? '';
    const inFile = besides(file, name);
    const [used, tests] = [users.filter(({ path }) => !isTest(path)), users.filter(({ path }) => isTest(path))];
    return [
      `${file.path}:${one.line}  ${one.says}`, ...(/^(\/\*\*|\*)/.test(above) ? [`  ${short(above.replace(/^\/?\*+\s*|\s*\*\/$/g, ''), 240)}`] : []),
      ...(inFile.length > 0 ? [`  used in this file by ${inFile.join(', ')}`] : []),
      `  used in ${used.length}:`, ...some(used.map(({ path }) => `    ${path}`), MOST_USERS),
      `  tests ${tests.length}:`, ...some(tests.map(({ path }) => `    ${path}`), 8), '',
    ];
  });
}
export function aboutFile(project: Project, path: string): string[] {
  const file = project.code.find((one) => one.path === path);
  if (!file) return [];
  const users = project.code.filter((one) => [...one.takes.values()].includes(path) || file.exports.some(({ name }) => one.takes.has(name) && one.takes.get(name) === null));
  const from = [...new Set([...file.takes.values()].filter((one) => one !== null))];
  return [
    `${path}  ${size(file)}`, ...(file.guide ? [`  ${file.guide}`] : []), '  gives:', ...file.exports.map((one) => `    ${one.line}  ${one.says}`),
    `  takes from:`, ...some(from.map((one) => `    ${one}`), MOST_USERS), `  used by:`, ...some(users.filter((one) => !isTest(one.path)).map((one) => `    ${one.path}`), MOST_USERS),
    `  tests:`, ...some(users.filter((one) => isTest(one.path)).map((one) => `    ${one.path}`), 8),
  ];
}
export function aboutFolder(project: Project, folder: string): string[] {
  const inside = project.code.filter(({ path }) => path.startsWith(`${folder}/`));
  const own = inside.filter(({ path }) => posix.dirname(path) === folder);
  const below = Map.groupBy(inside.filter((file) => !own.includes(file)), ({ path }) => path.slice(folder.length + 1).split('/')[0] ?? '');
  const guide = project.pages.find(({ path }) => path === `${folder}/README.md`);
  return [
    ...(guide ? [`${guide.path}  read this first, about ${Math.ceil(guide.text.length / 4)} tokens`] : []),
    ...own.map((file) => `${posix.basename(file.path)}  ${short(file.guide || file.exports.map(({ name }) => name).join(', '), 130)}`),
    ...[...below].map(([name, files]) => `${name}/  ${files.length} files`),
  ];
}

const parts = (text: string): string[] => text.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** "links", "linked" and "link" are the same word here. */
const stem = (word: string): string => (word.length > 4 ? word.replace(/(ing|ed|es|s)$/, '') : word);
const WEIGHTS = { path: 5, name: 4, guide: 3, text: 1 } as const;

/** Every word has to be somewhere in a file; where it stands says how much that means. */
export function aboutWords({ code, pages }: Project, words: readonly string[]): string[] {
  const wanted = words.flatMap(parts).map(stem);
  const has = (text: readonly string[], word: string): boolean => text.some((one) => one.startsWith(word));
  const found = code.filter(({ path }) => !isTest(path)).flatMap((file) => {
    const [path, guide] = [parts(file.path), parts(file.guide)];
    const named = file.exports.map((one) => ({ one, words: parts(one.name) }));
    const low = file.text.toLowerCase();
    const points = wanted.map((word) => (has(path, word) ? WEIGHTS.path : 0) + (named.some((one) => has(one.words, word)) ? WEIGHTS.name : 0) + (has(guide, word) ? WEIGHTS.guide : 0) + (low.includes(word) ? WEIGHTS.text : 0));
    const hits = named.filter(({ words: own }) => wanted.some((word) => has(own, word))).map(({ one }) => `${one.name}:${one.line}`);
    return points.includes(0) ? [] : [{ file, points: points.reduce((sum, one) => sum + one, 0), hits }];
  }).toSorted((a, b) => b.points - a.points || a.file.text.length - b.file.text.length);
  const read = pages.map(({ path, text }) => {
    const title = parts(`${path} ${text.split('\n').filter((line) => line.startsWith('#')).join(' ')}`);
    return { path, points: wanted.filter((word) => has(title, word)).length };
  }).filter(({ points }) => points === wanted.length).map(({ path }) => path);
  return [
    ...found.slice(0, MOST_FILES).map(({ file, hits }) => `${file.path}  ${short(file.guide, 110)}${hits.length > 0 ? `  [${hits.slice(0, 4).join(' ')}]` : ''}`),
    ...(found.length > MOST_FILES ? [`… and ${found.length - MOST_FILES} weaker ones. More words make it narrower.`] : []),
    ...(read.length > 0 ? ['', 'To read:', ...some(read.map((path) => `  ${path}`), 6)] : []),
  ];
}
