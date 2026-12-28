import { existsSync } from 'node:fs';
import type { Words } from '../../packages/shared/src/index.ts';
import { projectFiles, readProject, root } from '../files.ts';
import { textsIn } from './find.ts';
import type { Found } from './find.ts';
import { ENGLISH_ONLY, NOT_YET } from './englishOnly.ts';

/** Those that need a list. English stands in the code. */
export const TRANSLATED = ['de', 'fr'] as const;
type Translated = (typeof TRANSLATED)[number];
export const listPath = (language: Translated, list: string): string => `packages/words/${language}/${list}.json`;
export const readList = (language: Translated, list: string): Words => { const path = listPath(language, list); return existsSync(root + path) ? JSON.parse(readProject(path)) as Words : {}; };

/** `packages/web/src/account/Tokens.tsx` has its words in `web/account`. null: nobody reads anything of this file. */
function listOf(path: string): string | null {
  const [, pack, folder] = /^packages\/(web|shared|server|setup)\/src\/(?:([\w-]+)\/)?.*\.tsx?$/.exec(path) ?? [];
  if (!pack || path.endsWith('.d.ts') || [...ENGLISH_ONLY, ...NOT_YET].some((start) => path.startsWith(`packages/${start}`))) return null;
  return `${pack}/${folder ?? 'main'}`;
}
export interface Used extends Found { path: string }
/** Every text of the app, by the list that it belongs to, in the order of the files. */
export function usedTexts(): { lists: Map<string, Used[]>; problems: string[] } {
  const lists = new Map<string, Used[]>();
  const problems: string[] = [];
  for (const path of projectFiles()) {
    const list = listOf(path);
    if (list === null) continue;
    const isWeb = path.startsWith('packages/web/');
    const texts = textsIn(path, readProject(path), { isLate: !isWeb, keepsMessages: path.startsWith('packages/shared/') });
    problems.push(...texts.problems.map(({ line, what }) => `${path}:${line} ${what}`));
    if (texts.found.length > 0) lists.set(list, [...lists.get(list) ?? [], ...texts.found.map((one) => ({ ...one, path }))]);
  }
  return { lists, problems };
}
