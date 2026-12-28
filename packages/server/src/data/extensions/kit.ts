import { translate as translateNow } from '@sharetable/extension-kit/translate';
import type { ExtensionFiles, ExtensionPreview, Id } from '@sharetable/shared';
import { Turns } from './turns.ts';

/** Translating ends after this. Nothing of the code runs meanwhile. */
const LIMITS = { timeoutMs: 10_000, memoryMb: 256 } as const;
/** For the whole server. Each at work takes a processor and the memory above; the last one in the line waits 100 seconds at most. */
const turns = new Turns({ atOnce: 2, mostWaiting: 20 });

export const translate = (files: ExtensionFiles, userId: Id<'user'>, kind: 'preview' | 'publish'): Promise<ExtensionPreview> => turns.run({ userId, kind }, () => translateNow(files, LIMITS));
