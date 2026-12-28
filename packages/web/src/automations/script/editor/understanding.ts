import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { Reading } from '../code/Reading.ts';
import type { World } from '../code/world.ts';

/** What the editor asks for while somebody writes. The window changes it without a new editor. */
export interface Around { world: World; /** Chosen tables, fields and views go into the code as their IDs. */ withIds: boolean }
/** Longer than this nobody waits for a letter. Then what is known so far has to do. */
const PATIENCE_MS = 40;
const known = new WeakMap<ReturnType<typeof syntaxTree>, Reading>();
/** The code of the editor, understood. The same answer as long as nothing has changed. */
export function readingOf(state: EditorState, world: World, patience = PATIENCE_MS): Reading {
  const tree = ensureSyntaxTree(state, state.doc.length, patience) ?? syntaxTree(state);
  const before = known.get(tree);
  if (before?.world === world) return before;
  const reading = new Reading(tree, state.doc.toString(), world);
  known.set(tree, reading);
  return reading;
}
