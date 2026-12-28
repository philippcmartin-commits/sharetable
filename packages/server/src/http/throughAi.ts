import { AsyncLocalStorage } from 'node:async_hooks';
import type { ThroughAi } from '@sharetable/shared';

const calls = new AsyncLocalStorage<ThroughAi>();

/**
 * Every request that `work` sends to this server from inside counts as one of a program with an AI. It is known in here only: nothing that
 * somebody can put into a request says it, neither to pretend it nor to leave it out.
 */
export const throughAi = <T>(ai: ThroughAi, work: () => T): T => calls.run(ai, work);
export const aiNow = (): ThroughAi | undefined => calls.getStore();
