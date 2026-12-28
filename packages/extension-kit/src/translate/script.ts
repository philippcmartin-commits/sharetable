import { compileFunction } from 'node:vm';
import type { ExtensionFile } from '@sharetable/shared';
import { transform } from 'sucrase';
import type { Transform } from 'sucrase';
import { Mistake } from './problems.ts';

const line = (error: unknown): number | null => {
  const loc = (error as { loc?: { line?: unknown } }).loc?.line;
  return typeof loc === 'number' ? loc : null;
};
const TRANSFORMS: Record<string, Transform[]> = { ts: ['typescript', 'imports'], tsx: ['typescript', 'jsx', 'imports'], js: ['jsx', 'imports'], jsx: ['jsx', 'imports'] };

/** The body of a function with `require`, `module` and `exports`. Each line stays where it was. */
export function scriptOf({ path, text }: ExtensionFile): string {
  let code: string;
  try {
    // Without its own name for the file: sucrase would put it in front of its messages.
    ({ code } = transform(text, { transforms: TRANSFORMS[path.slice(path.lastIndexOf('.') + 1)] ?? [], jsxRuntime: 'automatic', production: true, disableESTransforms: true }));
  } catch (error) {
    if (error instanceof RangeError) throw new Mistake(path, 0, 'This file is nested too deeply');
    throw new Mistake(path, line(error) ?? 0, (error instanceof Error ? error.message : 'This file can not be read').replace(/^Error: /, '').replace(/ \(\d+:\d+\)$/, ''));
  }
  // Compiled and thrown away, never called. It finds what sucrase lets pass, and that the text is one body and doesn't end the function around it.
  try { compileFunction(code, ['require', 'module', 'exports'], { filename: 'extension' }); } catch (error) {
    const at = /^extension:(\d+)/.exec(error instanceof Error ? error.stack ?? '' : '')?.[1];
    throw new Mistake(path, Number(at ?? 0), error instanceof Error ? error.message : 'This file can not be read');
  }
  return code;
}
