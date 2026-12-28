import { parentPort, workerData } from 'node:worker_threads';
import type { ExtensionFile } from '@sharetable/shared';
import { work } from './work.ts';

// Its answer is the only thing that leaves this thread. `translate.ts` ends it.
parentPort?.postMessage(await work(workerData as ExtensionFile[]));
