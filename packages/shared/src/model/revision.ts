import { z } from 'zod';

/** What an answer calls `revision`: another text as soon as the thing changed. */
export const revisionSchema = z.string().min(1).max(60);
