import { z } from 'zod';
import type { Id } from '../model/ids.ts';

/** What the server puts into the address of a picture for strangers, as with files (`viewFileSchema`). */
export const signedPictureSchema = z.strictObject({ until: z.string().regex(/^\d{1,15}$/), proof: z.string().regex(/^[\w-]{43}$/) });
export interface SavedPicture { id: Id<'picture'> }
