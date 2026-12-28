import types from '@sharetable/extension-kit/extension.d.ts?raw';
import guide from '../../../../../../docs/extensions.md?raw';
import type { ExtensionFiles } from '@sharetable/shared';

// Everything in this file is for a program and stays in English: no text.
const HOW = `You write an extension for ShareTable, a table database. Below are the guide, the types of everything that can be imported, and the files as they are now.

Answer like this, so that the answer can be put in as it is:
- Every file that is new or changed, whole and not only the changed part. Nothing may be left out with words such as "the rest stays the same".
- Before each file one line with nothing but its path, for example App.tsx, and then its content in a code block.
- Files that you don't mention stay as they are.
- Use only what the guide and the types describe. There is no network, and no other package can be imported.
- Name tables and fields only by the keys in extension.json, and add there what you need in addition. Ask for no more tables, fields and rights than the extension needs.`;
const KINDS: Readonly<Record<string, string>> = { tsx: 'tsx', ts: 'ts', jsx: 'jsx', js: 'js', css: 'css', json: 'json', svg: 'xml' };

/** Longer than every row of backticks in the text, so that it can't end early. */
function inBlock(text: string, kind: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map(([row]) => row.length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${kind}\n${text.replace(/\n$/, '')}\n${fence}`;
}
/** Everything that an AI has to know, and nothing out of a base: no records, and no names of tables or fields that somebody has chosen. */
export const textForAi = (files: ExtensionFiles, wish: string): string => [ // no text
  `# What I want\n\n${wish.trim() || '(Write here what the extension should do or what should be different.)'}`, `# How to answer\n\n${HOW}`, `# The guide\n\n${guide.trim()}`, `# The types\n\n${inBlock(types, 'ts')}`, // no text
  `# The files as they are now\n\n${files.map(({ path, text }) => `${path}\n\n${inBlock(text, KINDS[path.split('.').at(-1) ?? ''] ?? '')}`).join('\n\n')}`, // no text
].join('\n\n');
