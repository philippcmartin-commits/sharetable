import { existsSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SCRIPT_LIMITS, SCRIPT_MOST } from '../../shared/src/automation/runs.ts';
import { SCRIPT_EXIT_MEMORY } from '../../shared/src/automation/scriptProtocol.ts';

interface RunnerCommand { program: string; args: string[]; env: Record<string, string> }
/** Goes along as the only argument, because the runner can't read the files of `packages/shared`. */
export interface RunnerSettings { memoryMb: number; most: typeof SCRIPT_MOST; exitWhenFull: number }

/** Where Node finds a package, and where that link leads. It reads through both. */
function foldersOf(name: string, from: string): { link: string; real: string } {
  const link = createRequire(from).resolve.paths(name)?.map((folder) => join(folder, name)).find((folder) => existsSync(folder));
  if (!link) throw new Error(`The package ${name} is missing`);
  return { link, real: realpathSync(link) };
}

let cLibrary: string | undefined;
/** Node names the version of glibc if it was built for that one. Asked once, because the report takes a moment. */
function libraryOfLinux(): string {
  if (cLibrary) return cLibrary;
  // Without the network, which it would look up name by name.
  Object.assign(process.report, { excludeNetwork: true });
  const { header } = process.report.getReport() as { header?: { glibcVersionRuntime?: string } };
  return cLibrary = header?.glibcVersionRuntime ? 'glibc' : 'musl';
}
/**
 * How the server starts a runner: `spawn(program, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })`.
 * `main`: where its `main.ts` lies, if this code was put somewhere else.
 * `memoryMb` is the setting of now. If another value arrives with `start`, the script still gets that one, but starts later.
 */
export function runnerCommand(memoryMb = DEFAULT_SCRIPT_LIMITS.memoryMb, main = fileURLToPath(new URL('./main.ts', import.meta.url))): RunnerCommand {
  const isolatedVm = foldersOf('isolated-vm', main);
  const loader = foldersOf('node-gyp-build', join(isolatedVm.real, 'package.json'));
  const readable = [dirname(main) + sep, ...[isolatedVm, loader].flatMap(({ link, real }) => [link + sep, real + sep])];
  const env: Record<string, string> = { TZ: 'UTC' };
  // On Linux `node-gyp-build` looks for a file of the system to find out which C library is there, and the runner may read nothing of the system.
  if (process.platform === 'linux') env['LIBC'] = libraryOfLinux();
  const settings: RunnerSettings = { memoryMb, most: SCRIPT_MOST, exitWhenFull: SCRIPT_EXIT_MEMORY };
  // Windows needs it to load its own libraries.
  if (process.env['SystemRoot']) env['SystemRoot'] = process.env['SystemRoot'];
  return {
    program: process.execPath,
    args: [
      '--permission', '--allow-addons', ...new Set(readable.map((path) => `--allow-fs-read=${path}*`)),
      '--no-node-snapshot', '--disable-warning=ExperimentalWarning', '--disable-warning=SecurityWarning',
      main, JSON.stringify(settings),
    ],
    env,
  };
}
