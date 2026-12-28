import { SCRIPT_REFERENCE } from '@sharetable/script-runner/reference';
import type { Node } from './nodes.ts';
import type { Table } from './world.ts';

export type ScriptKind = (typeof SCRIPT_REFERENCE)[number];
export type ScriptMember = ScriptKind['members'][number];

/** What is known about a value before the script runs. `table`: which one it belongs to, null where that isn't clear. */
export type Held =
  | { is: 'thing'; /** From the reference, such as "Record". */ kind: string; table: Table | null }
  | { is: 'method'; owner: string; member: ScriptMember; table: Table | null }
  | { is: 'list'; of: Held | null } | { is: 'listMethod'; name: string; list: Held } | { is: 'several'; each: readonly (Held | null)[] }
  | { is: 'promise'; of: Held | null }
  | { is: 'inputs' } | { is: 'text'; text: string } | { is: 'object'; node: Node } | { is: 'function'; node: Node };

const KINDS: ReadonlyMap<string | null, ScriptKind> = new Map(SCRIPT_REFERENCE.map((kind) => [kind.name, kind]));
export const GLOBALS: readonly ScriptMember[] = KINDS.get(null)?.members ?? [];
export const membersOf = (kind: string): readonly ScriptMember[] => KINDS.get(kind)?.members ?? [];
/** Of a class itself, such as `URL.canParse`. */
export const kindOfClass = (name: string): string => `typeof ${name}`;

/** "Promise<QueryResult>", "Table[]", "Record | null": the types as the reference writes them. null: nothing of ours. */
export function heldBy(type: string, table: Table | null): Held | null {
  const plain = type.replace(/ \| null$/, '');
  const inside = /^Promise<(.*)>$/.exec(plain)?.[1];
  if (inside !== undefined) return { is: 'promise', of: heldBy(inside, table) };
  if (plain.endsWith('[]')) return { is: 'list', of: heldBy(plain.slice(0, -2), table) };
  return KINDS.has(plain) ? { is: 'thing', kind: plain, table } : null;
}
/** What both have in common: a variable can get its value in several places. */
export function common(all: readonly (Held | null)[]): Held | null {
  const [first = null, ...rest] = all;
  return rest.reduce<Held | null>((a, b) => {
    if (a?.is !== b?.is || !a || !b) return null;
    if (a.is === 'thing' && b.is === 'thing') return a.kind === b.kind ? { ...a, table: a.table?.id === b.table?.id ? a.table : null } : null;
    if (a.is === 'text' && b.is === 'text') return a.text === b.text ? a : null;
    if ((a.is === 'list' && b.is === 'list') || (a.is === 'promise' && b.is === 'promise')) return { is: a.is, of: common([a.of, b.of]) };
    return a.is === 'inputs' ? a : null;
  }, first);
}

/** What a list can do, for people who begin. The reference only has what a script gets from us. */
export const LIST_MEMBERS: readonly ScriptMember[] = ([
  ['length', '', 'number', 'How many there are.'], ['map', 'make: (entry) => any', 'list', 'A new list with what the function makes of each entry.'],
  ['filter', 'test: (entry) => boolean', 'list', 'A new list with the entries for which the function gives true.'],
  ['find', 'test: (entry) => boolean', 'entry', 'The first entry for which the function gives true, or undefined.'],
  ['forEach', 'run: (entry) => void', 'void', 'Calls a function for each entry. It doesn\'t wait for await: use a for loop then.'],
  ['some', 'test: (entry) => boolean', 'boolean', 'Is there one for which the function gives true?'], ['every', 'test: (entry) => boolean', 'boolean', 'Does the function give true for all of them?'],
  ['includes', 'entry: any', 'boolean', 'Is this in the list?'], ['push', '...entries: any', 'number', 'Adds entries at the end.'],
  ['slice', 'from?: number, to?: number', 'list', 'A part of the list, as a new one.'],
    ['splice', 'from: number, count?: number', 'list', 'Takes entries out of the list and gives them: for batches of 50.'],
  ['sort', 'compare?: (a, b) => number', 'list', 'Sorts the list itself.'], ['join', 'between?: string', 'string', 'All entries as one text.'],
] as const).map(([name, parameters, gives, text]) => ({
  name, gives, text, kind: name === 'length' ? 'value' : 'function',
  parameters: parameters === '' ? [] : parameters.split(/, (?=\w+\??:)/).map((one) => { const [head = '', type = ''] = one.split(/: (.*)/);
    return { name: head.replace('?', ''), type, optional: head.endsWith('?') }; }),
}));
/** Those of the language that give the same entries again. */
export const SAME_ENTRIES: ReadonlySet<string> = new Set(['filter', 'slice', 'splice', 'sort', 'toSorted', 'reverse', 'toReversed', 'concat', 'toSpliced', 'with']);
export const ONE_ENTRY: ReadonlySet<string> = new Set(['find', 'findLast', 'at', 'pop', 'shift']);
/** Their function gets an entry first. */
export const EACH_ENTRY: ReadonlySet<string> = new Set(['map', 'flatMap', 'filter', 'forEach', 'find', 'findLast', 'findIndex', 'findLastIndex', 'some', 'every', 'sort', 'toSorted']);

/** "(idOrName) → Table" */
export function signatureOf({ kind, parameters, gives }: ScriptMember): string {
  const names = parameters.map(({ name, optional }) => `${name}${optional ? '?' : ''}`).join(', ');
  return kind === 'value' ? gives : `(${names})${gives === 'void' || kind === 'class' ? '' : ` → ${gives}`}`;
}
