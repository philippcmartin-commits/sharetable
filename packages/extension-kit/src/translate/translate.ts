import { Worker } from 'node:worker_threads';
import type { ExtensionFile } from '@sharetable/shared';
import { TRANSLATE_THREAD } from '../ownFiles.ts';
import type { Translated } from './work.ts';

const failed = (text: string): Translated => ({ ok: false, problems: [{ file: '', line: 0, text }] });

/**
 * Makes one script and one style sheet from the files of an extension, in a thread that is ended when it takes too long or too much memory. The code is
 * never run. Whatever is in the files, the answer is a list of problems and not an error. How many run at the same time is up to who calls this.
 */
export async function translate(files: readonly ExtensionFile[], { timeoutMs = 10_000, memoryMb = 256 }: { timeoutMs?: number; memoryMb?: number } = {}): Promise<Translated> {
  const worker = new Worker(TRANSLATE_THREAD, {
    workerData: files.map(({ path, text }) => ({ path, text })),
    // Nothing of the server gets in: no variables and no options of the command line.
    env: {}, execArgv: [], argv: [], stdin: false, stdout: true, stderr: true,
    resourceLimits: { maxOldGenerationSizeMb: memoryMb, maxYoungGenerationSizeMb: Math.min(32, memoryMb), stackSizeMb: 4 },
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    return await new Promise<Translated>((resolve) => {
      timer = setTimeout(() => { resolve(failed(`Translating took longer than ${timeoutMs / 1000} seconds`)); }, timeoutMs);
      worker.once('message', resolve);
      worker.once('error', (error: NodeJS.ErrnoException) => { resolve(failed(error.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'Translating needs too much memory' : 'These files can not be translated')); });
      worker.once('exit', () => { resolve(failed('These files can not be translated')); });
    });
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}
