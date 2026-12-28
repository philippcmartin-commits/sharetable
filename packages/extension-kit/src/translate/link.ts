import { MANIFEST_FILE } from '@sharetable/shared';
import type { ExtensionFile } from '@sharetable/shared';
import { BUILT_IN } from '../builtIn.ts';
import type { Linked } from '../builtIn.ts';
import { importsIn, resolveImport } from './imports.ts';
import { Mistake } from './problems.ts';
import type { Problem } from './problems.ts';
import { scriptOf } from './script.ts';

const STARTS = ['App.tsx', 'App.jsx', 'App.ts', 'App.js'];

function bodyOf(file: ExtensionFile): string {
  if (file.path.endsWith('.css')) return '';
  if (file.path.endsWith('.svg')) return `module.exports = ${JSON.stringify(`data:image/svg+xml,${encodeURIComponent(file.text.toWellFormed())}`)};`;
  if (!file.path.endsWith('.json')) return scriptOf(file);
  try { JSON.parse(file.text); } catch {
    // `manifest.ts` reports this one, with its line.
    if (file.path === MANIFEST_FILE) return '';
    throw new Mistake(file.path, 0, 'This is not valid JSON');
  }
  return `module.exports = JSON.parse(${JSON.stringify(file.text)});`;
}

/** One script that calls `sharetableStart` with all files that the start reaches. Every file is checked, also those that nothing imports. */
export function link(files: readonly ExtensionFile[]): { code: string } | { problems: Problem[] } {
  const problems: Problem[] = [];
  const paths = new Set(files.map((file) => file.path));
  const bodies = new Map<string, { body: string; imports: Map<string, string> }>();
  for (const file of files) {
    try {
      const body = bodyOf(file);
      const imports = new Map<string, string>();
      if (/\.[jt]sx?$/.test(file.path)) {
        for (const asked of importsIn(body)) {
          try { imports.set(asked.name, resolveImport(file.path, asked, paths)); } catch (error) { if (error instanceof Mistake) problems.push(error.problem); else throw error; }
        }
      }
      bodies.set(file.path, { body, imports });
    } catch (error) { if (error instanceof Mistake) problems.push(error.problem); else throw error; }
  }
  const start = STARTS.find((path) => paths.has(path));
  if (start === undefined) problems.push({ file: '', line: 0, text: 'There is no file App.tsx. What it exports as default is what people see.' });
  if (problems.length > 0 || start === undefined) return { problems: problems.slice(0, 100) };

  const reached = [start];
  for (const path of reached) for (const next of bodies.get(path)?.imports.values() ?? []) if (bodies.has(next) && !reached.includes(next)) reached.push(next);
  const head: Linked = { start: 0, files: reached, lines: [], imports: [] };
  const parts: string[] = [];
  let line = 2;
  for (const path of reached) {
    const { body, imports } = bodies.get(path) ?? { body: '', imports: new Map<string, string>() };
    head.lines.push(line + 1);
    head.imports.push([...imports].map(([name, target]) => [name, bodies.has(target) ? reached.indexOf(target) : -1 - (BUILT_IN as readonly string[]).indexOf(target)]));
    const part = `function (require, module, exports) {\n${body}\n},\n`;
    parts.push(part);
    line += part.split('\n').length - 1;
  }
  return { code: `sharetableStart(${JSON.stringify(head)}, [\n${parts.join('')}]);\n` };
}
