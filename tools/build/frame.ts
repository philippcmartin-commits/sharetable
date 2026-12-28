import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { rolldown } from 'rolldown';
import { root } from '../files.ts';

/** Where the server that runs from the source looks for it (`packages/extension-kit/src/ownFiles.ts`). */
const FROM_SOURCE = join(root, 'packages/extension-kit/dist/frame.js');

/** The script that runs in the closed frame of an extension, with React and everything an extension can import. One text that stands inside a page. */
export async function frameScript(): Promise<string> {
  const bundle = await rolldown({
    input: join(root, 'packages/extension-kit/src/frame/main.tsx'), platform: 'browser', tsconfig: false, moduleTypes: { '.css': 'text' },
    transform: { jsx: { runtime: 'automatic' }, define: { 'process.env.NODE_ENV': '"production"' } },
    onLog: (level, log) => { if (level === 'warn') throw new Error(log.message); },
  });
  const { output } = await bundle.generate({ format: 'iife', minify: true, codeSplitting: false });
  await bundle.close();
  // Nothing in it may end the element it stands in. In a text of JavaScript `\/` and `\!` are the same signs.
  const script = output[0].code.replaceAll('\r\n', '\n').replace(/<\/(?=script)/gi, '<\\/').replace(/<!--/g, '<\\!--');
  if (script.includes('invalid_union')) throw new Error('The frame has zod in it. Import only types from files of "shared" that have schemas.');
  if (/\beval\(|new Function\(/.test(script)) throw new Error('The frame makes code from text, which its policy refuses');
  return script;
}
/** Several tools do this at the same time, so the file is changed only if it is another one, and at once. */
export async function buildFrame(): Promise<void> {
  const file = FROM_SOURCE;
  const script = await frameScript();
  if (existsSync(file) && readFileSync(file, 'utf8') === script) return;
  mkdirSync(dirname(file), { recursive: true });
  const beside = `${file}.${process.pid}`;
  writeFileSync(beside, script);
  renameSync(beside, file);
}
/** Vitest calls it before all tests (`vitest.config.ts`), because `framePage` needs the file. */
export const setup = (): Promise<void> => buildFrame();

if (import.meta.main) {
  await buildFrame();
  console.log(`Built ${FROM_SOURCE}`);
}
