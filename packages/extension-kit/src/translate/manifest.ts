import { MANIFEST_FILE, extensionManifestSchema } from '@sharetable/shared';
import type { ExtensionFile, ExtensionManifest } from '@sharetable/shared';
import { lineAt } from './problems.ts';
import type { Problem } from './problems.ts';

/** Where a part of the JSON stands, found by the last name on the way to it. It is only a hint, so a wrong guess does no harm. */
function lineOf(text: string, path: readonly PropertyKey[]): number {
  let at = 0;
  for (const part of path) {
    if (typeof part !== 'string') continue;
    const next = text.indexOf(JSON.stringify(part), at);
    if (next >= 0) at = next;
  }
  return lineAt(text, at);
}
export function readManifest(files: readonly ExtensionFile[]): { manifest: ExtensionManifest } | { problems: Problem[] } {
  const file = MANIFEST_FILE;
  const text = files.find((one) => one.path === file)?.text;
  if (text === undefined) return { problems: [{ file, line: 0, text: `Every extension needs a file ${file}. It says what the extension is called and which tables and fields it needs.` }] };
  let said: unknown;
  try { said = JSON.parse(text); } catch (error) {
    const place = /position (\d+)/.exec(String(error))?.[1];
    return { problems: [{ file, line: place === undefined ? 0 : lineAt(text, Number(place)), text: 'This is not valid JSON' }] };
  }
  const read = extensionManifestSchema.safeParse(said);
  if (read.success) return { manifest: read.data };
  return { problems: read.error.issues.slice(0, 20).map(({ path, message }) => ({ file, line: lineOf(text, path), text: `${path.length > 0 ? `${path.join('.').slice(0, 200)}: ` : ''}${message}`.slice(0, 1000) })) };
}
