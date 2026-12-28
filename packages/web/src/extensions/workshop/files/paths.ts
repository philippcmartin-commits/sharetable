import { EXTENSION_PATH, MANIFEST_FILE, t } from '@sharetable/shared';
import type { ExtensionFile, ExtensionFiles } from '@sharetable/shared';

/** What is wrong with a path for a new file. null: nothing. */
export function pathProblem(path: string, files: ExtensionFiles, /** Of the file that gets this path. */ now: string | null = null): string | null {
  if (!EXTENSION_PATH.test(path)) return t('A path looks like Card.tsx or parts/Card.tsx. It ends with .tsx, .ts, .jsx, .js, .css, .json or .svg.');
  return files.some((one) => one.path !== now && one.path.toLowerCase() === path.toLowerCase()) ? t('There is a file called {name} already.', { name: path }) : null;
}
const rank = (path: string): number => (path === MANIFEST_FILE ? 0 : /^App\.[jt]sx?$/.test(path) ? 1 : 2);
export const inOrder = (files: ExtensionFiles): ExtensionFiles => files.toSorted((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path));
/** `next` replaces files with the same path and brings new ones along. All others stay. */
export function withFiles(files: ExtensionFiles, next: readonly ExtensionFile[]): ExtensionFiles {
  const fresh = new Map(next.map((one) => [one.path.toLowerCase(), one]));
  const kept = files.map((one) => { const other = fresh.get(one.path.toLowerCase()); fresh.delete(one.path.toLowerCase()); return other ? { path: one.path, text: other.text } : one; });
  return [...kept, ...fresh.values()];
}
export const withText = (files: ExtensionFiles, path: string, text: string): ExtensionFiles => files.map((one) => (one.path === path ? { path, text } : one));

export interface FileChanges { added: string[]; changed: string[]; gone: string[] }
export function fileChanges(before: ExtensionFiles, after: ExtensionFiles): FileChanges {
  const old = new Map(before.map(({ path, text }) => [path, text]));
  const now = new Set(after.map(({ path }) => path));
  return {
    added: after.filter(({ path }) => !old.has(path)).map(({ path }) => path), changed: after.filter(({ path, text }) => old.has(path) && old.get(path) !== text).map(({ path }) => path),
    gone: before.filter(({ path }) => !now.has(path)).map(({ path }) => path),
  };
}
