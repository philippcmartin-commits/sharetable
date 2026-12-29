import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { GROUNDS } from '../packages/web/src/look/accent.ts';
import { report, root } from './files.ts';
import { MAX_FIRST_SCREEN_KB, MAX_FORM_PAGE_KB } from './limits.ts';

/** Builds the app in the browser into a folder of its own and looks at the result: how much the first screen loads, and what must not be in it. */
interface Chunk { file: string; isEntry?: boolean; imports?: string[]; css?: string[]; assets?: string[] }
const out = mkdtempSync(join(tmpdir(), 'toastable-web-'));
const problems: string[] = [];
const tokens = readFileSync(`${root}packages/web/src/look/tokens.css`, 'utf8');
for (const [key, name] of [['ground', 'ground'], ['surface', 'surface'], ['raised', 'raised'], ['hover', 'hover'], ['ink', 'ink'], ['inkSoft', 'ink-soft'], ['lineControl', 'line-control']] as const) {
  if (!tokens.includes(`--${name}: light-dark(${GROUNDS.light[key]}, ${GROUNDS.dark[key]});`)) problems.push(`--${name} is another colour in look/accent.ts than in look/tokens.css, so chosen colours are measured against the wrong one`);
}
try {
  await build({ root: `${root}packages/web`, configFile: `${root}packages/web/vite.config.ts`, logLevel: 'error', build: { outDir: out, emptyOutDir: true } });
  const manifest = JSON.parse(readFileSync(join(out, '.vite/manifest.json'), 'utf8')) as Record<string, Chunk>;
  /** What the start of the page loads together with one of the two things it can show (`src/main.tsx`). */
  const loadedFor = (part: string, what: string, most: number): number => {
    const files = new Set<string>();
    const add = (name: string): void => {
      const chunk = manifest[name];
      if (!chunk || files.has(chunk.file)) return;
      files.add(chunk.file);
      for (const css of chunk.css ?? []) files.add(css);
      (chunk.imports ?? []).forEach(add);
    };
    if (!manifest[part]) problems.push(`${part} is no part of its own any more, so its size can't be told`);
    [...Object.keys(manifest).filter((name) => manifest[name]?.isEntry), part].forEach(add);
    const kb = [...files].reduce((sum, file) => sum + gzipSync(readFileSync(join(out, file))).length, 0) / 1024;
    if (kb > most) problems.push(`${what} loads ${kb.toFixed(0)} kB compressed, the limit is ${most}`);
    return kb;
  };
  const [app, form] = [loadedFor('src/shell/App.tsx', 'The first screen', MAX_FIRST_SCREEN_KB), loadedFor('src/forms/open/OpenPage.tsx', 'The page of a form', MAX_FORM_PAGE_KB)];

  const files = readdirSync(join(out, 'files'));
  for (const file of files.filter((name) => name.endsWith('.js'))) {
    const code = readFileSync(join(out, 'files', file), 'utf8');
    if (code.includes('invalid_union')) problems.push(`${file} has zod in it. Import only types from files of "shared" that have schemas.`);
    if (/\beval\(|new Function\(/.test(code)) problems.push(`${file} makes code from text, which the Content-Security-Policy refuses`);
  }
  const page = readFileSync(join(out, 'index.html'), 'utf8');
  if (/<style|<script(?![^>]*\bsrc=)|\son[a-z]+=|\sstyle=/.test(page)) problems.push('The page has a script or style inside, which the Content-Security-Policy refuses');
  if (/https?:\/\/(?!www\.w3\.org)/.test(page)) problems.push('The page loads something from another server');
  if (!existsSync(join(out, 'files'))) problems.push('The build made no files');
  report('web', problems, `first screen ${app.toFixed(0)} kB compressed, form by link ${form.toFixed(0)} kB, ${files.length} files`);
} finally { rmSync(out, { recursive: true, force: true }); }
