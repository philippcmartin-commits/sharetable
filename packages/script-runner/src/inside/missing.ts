/** Left out on purpose (decision 016), but known from elsewhere. Calling one says so, instead of "undefined is not a function". */
export const MISSING: Readonly<Record<string, { names: readonly string[]; why: string }>> = {
  '': { names: ['require'], why: 'a script can\'t load modules' },
  classes: { names: ['FormData', 'Blob', 'File', 'ReadableStream', 'WebSocket', 'XMLHttpRequest'], why: 'fetch takes a text, URLSearchParams or bytes, and answers at once with everything' },
  base: { names: ['createTableAsync'], why: 'a script can\'t change tables and fields' },
  table: { names: ['createFieldAsync', 'updateNameAsync', 'updateDescriptionAsync'], why: 'a script can\'t change tables and fields' },
  field: { names: ['updateNameAsync', 'updateDescriptionAsync', 'updateOptionsAsync'], why: 'a script can\'t change tables and fields' },
  input: {
    names: ['textAsync', 'buttonsAsync', 'tableAsync', 'viewAsync', 'fieldAsync', 'recordAsync', 'fileAsync'],
    why: 'nobody sits in front of a script. Give the step an input and read it with input.config()',
  },
  output: { names: ['text', 'markdown', 'table', 'inspect', 'clear'], why: 'a script has no page. Use console.log(), or output.set() for later steps' },
  console: { names: ['table', 'dir', 'trace', 'assert', 'count', 'group', 'groupEnd', 'time', 'timeEnd'], why: 'use console.log()' },
  response: { names: ['blob', 'formData'], why: 'use text(), json() or arrayBuffer()' },
};

const fullName = (owner: string, name: string): string => (owner === '' || owner === 'classes' ? name : `${owner}.${name}`);
/** Functions that only say that they aren't there. */
export function missing(owner: keyof typeof MISSING & string): Record<string, () => never> {
  const out: Record<string, () => never> = {};
  const { names = [], why = '' } = MISSING[owner] ?? {};
  for (const name of names) out[name] = () => { throw new Error(`${fullName(owner, name)} isn't available here: ${why}.`); };
  return out;
}
/** The same for what scripts would use with `new`. */
export function missingClasses(): Record<string, abstract new () => object> {
  return Object.fromEntries(Object.entries(missing('classes')).map(([name, say]) => [name, class { constructor() { say(); } }]));
}
/** Adds them to the objects of a class. */
export function addMissing(kind: abstract new (...given: never[]) => object, owner: keyof typeof MISSING & string): void {
  for (const [name, value] of Object.entries(missing(owner))) Object.defineProperty(kind.prototype, name, { value, configurable: true, writable: true });
}
