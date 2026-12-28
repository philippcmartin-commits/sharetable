import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Set by `tools/build/program.ts`, which puts the program into a folder of its own with everything it needs. */
declare const BUILT_VERSION: string | undefined;
export const IS_BUILT = typeof BUILT_VERSION === 'string';
const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export const VERSION = typeof BUILT_VERSION === 'string' ? BUILT_VERSION : 'from the source';
/** The app in the browser. */
export const APP_FOLDER = at(IS_BUILT ? './app' : '../../../web/dist');
/** Makes the backups in a thread of its own. */
export const BACKUP_THREAD = at(IS_BUILT ? './backup.js' : '../backup/thread.ts');
/** Moves the log beside the database into it, in a thread of its own. */
export const LOG_THREAD = at(IS_BUILT ? './log.js' : '../db/logThread.ts');
/** Nothing of the data belongs in there. Installed, there are several versions beside each other (`packages/setup`). */
export const PROGRAM_FOLDER = at(!IS_BUILT ? '../../../..' : basename(dirname(at('.'))) === 'versions' ? '../..' : '.');
/** What each version brought. */
export const CHANGELOG = at(IS_BUILT ? './CHANGELOG.md' : '../../../../CHANGELOG.md');
/** The same in other languages. */
export const CHANGES = at(IS_BUILT ? './changes' : '../../../../docs/changes');
/** Says which version this is and where the project lies. */
export const MANIFEST = at(IS_BUILT ? './package.json' : '../../../../package.json');
/** The process around each script. It may read nothing but its own folder. */
export const RUNNER = at(IS_BUILT ? './runner/main.ts' : '../../../script-runner/src/main.ts');
