import { extensionFilesSchema } from '@sharetable/shared';
import type { ExtensionFile, ExtensionManifest } from '@sharetable/shared';
import { link } from './link.ts';
import { readManifest } from './manifest.ts';
import { Mistake } from './problems.ts';
import type { Problem } from './problems.ts';
import { stylesOf } from './styles.ts';

/** `code`: one script for the frame. `css`: all styles. Both can be stored and are given to the frame as they are. */
export type Translated = { ok: true; code: string; css: string; manifest: ExtensionManifest } | { ok: false; problems: Problem[] };

/** Can take for ever with hostile files. Only for the thread and for tests. */
export async function work(given: readonly ExtensionFile[]): Promise<Translated> {
  const read = extensionFilesSchema.safeParse(given);
  if (!read.success) {
    return { ok: false, problems: read.error.issues.slice(0, 20).map(({ path, message }) => {
      const named = typeof path[0] === 'number' ? given[path[0]]?.path : undefined;
      return { file: typeof named === 'string' ? named.slice(0, 200) : '', line: 0, text: message };
    }) };
  }
  const files = read.data;
  try {
    const manifest = readManifest(files);
    const linked = link(files);
    const styles = await stylesOf(files);
    if ('manifest' in manifest && 'code' in linked && 'css' in styles) return { ok: true, code: linked.code, css: styles.css, manifest: manifest.manifest };
    return { ok: false, problems: [manifest, linked, styles].flatMap((part) => ('problems' in part ? part.problems : [])) };
  } catch (error) {
    if (error instanceof Mistake) return { ok: false, problems: [error.problem] };
    throw error;
  }
}
