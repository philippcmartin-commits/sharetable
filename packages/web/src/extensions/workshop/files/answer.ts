import { EXTENSION_PATH, MANIFEST_FILE } from '@sharetable/shared';
import type { ExtensionFile, ExtensionFiles } from '@sharetable/shared';

export interface Answer {
  files: ExtensionFiles; /** Blocks of code of which nobody can tell which file they are. */ unnamed: number;
  /** Paths of files in which something seems to be left out. */ cut: string[];
}
const FENCE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
const LEFT_OUT = /\.\.\.\s+(?:the\s+)?(?:rest|remaining|existing|unchanged|other|same)\b|\b(?:rest of (?:the|your) (?:code|file|component)|remains? (?:the same|unchanged)|unchanged code|existing code)\b/i;

/** The one path in a line, however it is dressed: "**App.tsx**", "### `parts/Card.tsx` (new)", "```tsx title="App.tsx"". */
function pathIn(line: string): string | null {
  const found = [...new Set((line.match(/[\w./-]*\w\.(?:tsx|ts|jsx|js|css|json|svg)(?![\w.])/g) ?? []).map((one) => one.replace(/^(?:\.?\/)+/, '')))].filter((one) => EXTENSION_PATH.test(one));
  return found.length === 1 ? found[0] ?? null : null;
}
/** A first line that is only a comment with the path. It says where the text belongs and is no part of it. */
function pathInside(text: string): { path: string; text: string } | null {
  const [first = '', ...rest] = text.split('\n');
  const comment = /^\s*(?:\/\/|\/\*|<!--|\{\/\*)\s*(?:file:?\s*)?(\S+?)\s*(?:\*\/\}?|-->)?\s*$/i.exec(first)?.[1];
  const path = comment === undefined ? null : pathIn(comment);
  return path === null ? null : { path, text: rest.join('\n').replace(/^\n/, '') };
}
const isManifest = (text: string): boolean => { try { const said: unknown = JSON.parse(text); return typeof said === 'object' && said !== null && 'name' in said; } catch { return false; } };

/** Reads the files out of what an AI has written, in Markdown as they all write it. If a file comes twice, the last one counts. */
export function readAnswer(text: string): Answer {
  const files = new Map<string, ExtensionFile>();
  let unnamed = 0;
  let before = '';
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at] ?? '';
    const [, fence, info = ''] = FENCE.exec(line) ?? [];
    if (!fence) { if (line.trim() !== '') before = line; continue; }
    const start = at + 1;
    const isEnd = (one: string): boolean => { const mark = one.trim(); return mark.length >= fence.length && mark === fence[0]?.repeat(mark.length); };
    at = start;
    while (at < lines.length && !isEnd(lines[at] ?? '')) at += 1;
    const inside = lines.slice(start, at).join('\n');
    const named = pathIn(info) ?? pathIn(before);
    const own = pathInside(inside);
    // Said twice, above and inside: then the comment is still no part of the file.
    const file = own && (named === null || named === own.path) ? own : named !== null ? { path: named, text: inside } : isManifest(inside) ? { path: MANIFEST_FILE, text: inside } : null;
    if (file) files.set(file.path.toLowerCase(), { path: file.path, text: `${file.text}\n` }); else if (inside.trim() !== '') unnamed += 1;
    before = '';
  }
  const all = [...files.values()];
  return { files: all, unnamed, cut: all.filter((one) => LEFT_OUT.test(one.text)).map(({ path }) => path) };
}
/** The name that the files give the extension. null: none that can be read. */
export function nameIn(files: ExtensionFiles): string | null {
  try {
    const said: unknown = JSON.parse(files.find(({ path }) => path === MANIFEST_FILE)?.text ?? '');
    const name = typeof said === 'object' && said !== null && 'name' in said ? said.name : null;
    return typeof name === 'string' && name.trim() !== '' ? name.trim().slice(0, 120) : null;
  } catch { return null; }
}
