import { ENGLISH, spoken } from './speech.ts';
import type { Said } from './speech.ts';

/** What a schema says about a value, if the text has values of its own. Schemas only keep a plain text, and that is English for programs, so the rest goes along in `params`. */
export const refusal = (said: Said): { message: string; params: { said: Said } } => ({ message: spoken(said, ENGLISH), params: { said } });
/** The same for whoever reads it. One without values is its own key. */
export const saidIn = ({ message, ...issue }: { message: string; params?: unknown }): Said => (issue.params as { said?: Said } | undefined)?.said ?? message;
