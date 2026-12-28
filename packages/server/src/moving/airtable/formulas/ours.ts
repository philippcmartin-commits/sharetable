import { RECORD_FUNCTIONS } from '../../../formula/functions/record.ts';
import { FUNCTIONS } from '../../../formula/functions/index.ts';

interface Takes { least: number; most: number; isAboutRecord: boolean }
/** How many values each function takes here. */
export const functionsHelp: ReadonlyMap<string, Takes> = new Map<string, Takes>([
  ...[...FUNCTIONS.values()].map(({ name, minArgs, maxArgs }) => [name, { least: minArgs, most: maxArgs ?? Infinity, isAboutRecord: false }] as const),
  ...RECORD_FUNCTIONS.map(({ name }) => [name, { least: 0, most: name === 'LAST_MODIFIED_TIME' ? Infinity : 0, isAboutRecord: true }] as const),
]);
