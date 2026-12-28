import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));

function git(...args: string[]): string[] {
  const { status, stdout } = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 100_000_000 });
  if (status === 0) return stdout.split('\n');
  console.error('The checks ask Git which files belong to the project. Get it with "git clone", or run "git init" in this folder once.');
  process.exit(1);
}
/** Files Git knows or would add, so ignored folders never count. */
export function projectFiles(): string[] {
  return git('ls-files', '--cached', '--others', '--exclude-standard').filter((path) => path && existsSync(root + path));
}
/** Source files that .gitignore hides. They would be missing from every commit and every check. */
export function hiddenSources(): string[] {
  return git('ls-files', '--others', '--ignored', '--exclude-standard', '--', 'packages', 'tools', 'docs').filter((path) => /^(packages\/[^/]+\/(src|test)|tools|docs)\//.test(path));
}
export const readProject = (path: string): string => readFileSync(root + path, 'utf8');
export const isCode = (path: string): boolean => /\.([cm]?[jt]sx?|css|ps1)$/.test(path);

export function report(name: string, problems: string[], good: string): void {
  if (problems.length === 0) { console.log(`${name}: ok, ${good}`); return; }
  console.error(`${name}: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exitCode = 1;
}
