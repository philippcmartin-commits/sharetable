import { posix } from 'node:path';
import { projectFiles, readProject } from '../files.ts';

/** What the page of a form loads (`packages/web/src/main.tsx`). */
const BEGINS = ['packages/web/src/main.tsx', 'packages/web/src/forms/open/OpenPage.tsx'];
/** Not `import type`, and not `import(…)`, which is only loaded when it is needed. */
const IMPORT = /^(?:import|export) (?!type\b)[^;]*?from '(\.[^']+\.tsx?)'/gm;

/** The lists with texts that somebody can read who only opened a form by its link: they don't load those of the whole app. */
export function formLists(lists: readonly string[], read: (path: string) => string = readProject, files: readonly string[] = projectFiles()): string[] {
  const [seen, known] = [new Set<string>(), new Set(files)];
  const add = (path: string): void => {
    if (seen.has(path) || !known.has(path)) return;
    seen.add(path);
    for (const [, to] of read(path).matchAll(IMPORT)) if (to) add(posix.join(posix.dirname(path), to));
  };
  BEGINS.forEach(add);
  const folders = new Set([...seen].map((path) => `web/${/^packages\/web\/src\/([\w-]+)\//.exec(path)?.[1] ?? 'main'}`));
  return lists.filter((list) => list.startsWith('shared/') || folders.has(list));
}
