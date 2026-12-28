import { FRAME_LIMITS } from '@sharetable/shared';
import type { Linked } from '../builtIn.ts';
import { say } from './port.ts';

export interface Trouble { text: string; file: string | null; line: number | null }
let linked: Linked | null = null;
let count = 0;
export const placesAre = (of: Linked): void => { linked = of; };

/** The first place in a stack that belongs to a file of the extension. Each file keeps its lines in the script, so counting is enough. */
function placeOf(stack: string): Pick<Trouble, 'file' | 'line'> {
  for (const found of stack.matchAll(/blob:[^\s)]*?:(\d+):\d+/g)) {
    const at = Number(found[1]);
    const index = linked?.lines.findLastIndex((first) => first <= at) ?? -1;
    if (linked && index >= 0) return { file: linked.files[index] ?? null, line: at - (linked.lines[index] ?? 0) + 1 };
  }
  return { file: null, line: null };
}
export function troubleOf(error: unknown): Trouble {
  // Anything can be thrown, also something that fails when it is made a text.
  try {
    const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return { text: text.slice(0, FRAME_LIMITS.trouble), ...placeOf(error instanceof Error ? String(error.stack) : '') };
  } catch { return { text: 'Something was thrown that can not be shown', file: null, line: null }; }
}
export function report(error: unknown): Trouble {
  const trouble = troubleOf(error);
  count += 1;
  if (count <= FRAME_LIMITS.troubles) say({ kind: 'trouble', ...trouble });
  return trouble;
}
export function listenForTroubles(): void {
  addEventListener('error', (event) => { if (event.error || event.message) report(event.error ?? event.message); });
  addEventListener('unhandledrejection', (event) => { report(event.reason); });
}
