import { z } from 'zod';
import { EXTENSION_LIMITS, EXTENSION_PATH } from './fileLimits.ts';
import { refusal } from '../language/refusal.ts';
import { phrase } from '../language/speech.ts';

const bytesIn = new TextEncoder();
const fileSchema = z.strictObject({
  path: z.string().max(EXTENSION_LIMITS.pathLength).regex(EXTENSION_PATH, phrase('Paths look like App.tsx or parts/List.tsx and end with .tsx, .ts, .jsx, .js, .css, .json or .svg')),
  text: z.string().max(EXTENSION_LIMITS.bytes),
});
/** A list and not an object, so that no path can be mistaken for something every object has. */
export const extensionFilesSchema = z.array(fileSchema).max(EXTENSION_LIMITS.files).superRefine((files, ctx) => {
  const seen = new Set<string>();
  let bytes = 0;
  for (const [index, { path, text }] of files.entries()) {
    // Two names that differ only so would be one file on some disks.
    const plain = path.toLowerCase();
    if (seen.has(plain)) ctx.addIssue({ code: 'custom', ...refusal(phrase('There are two files called {path}', { path })), path: [index, 'path'] });
    seen.add(plain);
    bytes += bytesIn.encode(text).length;
  }
  if (bytes > EXTENSION_LIMITS.bytes) ctx.addIssue({ code: 'custom', ...refusal(phrase('All files together can have {size} MB', { size: EXTENSION_LIMITS.bytes / 1_000_000 })) });
});
