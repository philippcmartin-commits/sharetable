import type { ScriptError } from '../../../shared/src/index.ts';
import { problemOf } from './position.ts';
import { isError } from './world/kinds.ts';
import { show } from './show.ts';

/** Reads a text of a thrown value. It can be a trap: a getter that throws, or no text at all. */
function textOf(value: object, name: string): string | null {
  try {
    const text = (value as Record<string, unknown>)[name];
    return typeof text === 'string' ? text : null;
  } catch { return null; }
}

/** Anything can be thrown, not only errors. */
export function describeThrown(thrown: unknown): ScriptError {
  const name = typeof thrown === 'object' && thrown !== null ? textOf(thrown, 'name') : null;
  const message = typeof thrown === 'object' && thrown !== null ? textOf(thrown, 'message') : null;
  if (!isError(thrown) && message === null) return problemOf('Error', show(thrown), '');
  return problemOf(name || 'Error', message ?? '', textOf(thrown as object, 'stack') ?? '');
}
