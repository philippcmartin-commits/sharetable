import type { FieldType } from '@sharetable/shared';
import { inQuotes } from '../code/problems.ts';
import type { World } from '../code/world.ts';

/** Names for the examples, already with their quotes: those of the first table, so an example can be tried as it stands. */
interface Named { table: string; field: string; /** What could be written into the field. */ value: string; view: string; input: string; secret: string; output: string }
const SAMPLES: Partial<Record<FieldType, string>> = { text: '\'New text\'', longText: '\'New text\'', number: '5', checkbox: 'true', rating: '3', email: '\'mail@example.com\'',
  url: '\'https://example.com\'' };
export function namedFor({ tables: [table], inputs, secrets, outputs }: World): Named {
  const field = table?.fields.find(({ type }) => SAMPLES[type] !== undefined);
  const quoted = (name: string | undefined, instead: string): string => inQuotes(name ?? instead, '\'');
  return {
    table: quoted(table?.name, 'Projects'), field: quoted(field?.name, 'Name'), value: (field && SAMPLES[field.type]) ?? '\'New text\'', view: quoted(table?.views[0]?.name, 'All'),
    input: quoted(inputs[0], 'recordId'), secret: quoted(secrets[0], 'API_KEY'), output: quoted(outputs[0]?.name, 'result'),
  };
}

type Example = (named: Named) => string;
const lines = (...all: string[]): string => all.join('\n');
const URL_TEXT = '\'https://example.com/list?page=2&tag=a&tag=b\'';
const TABLE: Example = ({ table }) => `const table = base.getTable(${table});\n`;
const QUERY: Example = (named) => `${TABLE(named)}const query = await table.selectRecordsAsync({ fields: [${named.field}] });\n`;
const FIRST: Example = (named) => `${QUERY(named)}const [record] = query.records;\n`;
const ANSWER = 'const answer = await fetch(\'https://example.com/list\');\n';
const REQUEST = 'const request = new Request(\'https://example.com/list\', { method: \'POST\', body: \'{"page":2}\' });\n';
const BYTES = (what: string): string => `const bytes = await ${what}.arrayBuffer();\nconsole.log(bytes.byteLength);`;
const STOP = 'const stop = new AbortController();\n';
/** For Headers and URLSearchParams, which can do the same with their names and values. */
const pairs = (make: string, name: string, value: string): Record<string, Example> => {
  const all = (body: string): Example => () => `${make}${body}`;
  return {
    append: all(`all.append('${name}', '${value}');`), delete: all(`all.delete('${name}');`), get: all(`console.log(all.get('${name}'));`),
      has: all(`if (!all.has('${name}')) console.warn('It is missing');`),
    set: all(`all.set('${name}', '${value}');`), forEach: all('all.forEach((value, name) => { console.log(name, value); });'), keys: all('for (const name of all.keys()) console.log(name);'),
    values: all('for (const value of all.values()) console.log(value);'), entries: all('for (const [name, value] of all.entries()) console.log(name, value);'),
  };
};
const select = (from: Example, name: string): Record<string, Example> => ({
  selectRecordsAsync: (named) => lines(
    `${from(named)}const query = await ${name}.selectRecordsAsync({`,
    `  fields: [${named.field}],`,
    `  sorts: [{ field: ${named.field}, direction: 'desc' }],`,
    '});',
    'console.log(query.records.length);',
  ),
  selectRecordAsync: (named) => lines(
    `${from(named)}const { records: [first] } = await ${name}.selectRecordsAsync({ fields: [] });`,
    `const again = first ? await ${name}.selectRecordAsync(first.id, { fields: [${named.field}] }) : null;`,
    'console.log(again?.name);',
  ),
});
const logs = (name: string): Example => () => `console.${name}('Records:', 5);`;

/** One example for each function, by its kind and its name. A test runs all of them in the real runner. */
const EXAMPLES: Readonly<Record<string, Readonly<Record<string, Example>>>> = {
  '': {
    base: ({ table }) => `const table = base.getTable(${table});`, input: () => 'const config = input.config();', output: ({ output }) => `output.set(${output}, 5);`,
    console: () => 'console.log(\'It has begun\');', crypto: () => 'const id = crypto.randomUUID();',
    fetch: ({ secret }) => lines(
      'const answer = await fetch(\'https://example.com/messages\', {',
      '  method: \'POST\',',
      `  headers: { 'Content-Type': 'application/json', Authorization: \`Bearer \${input.secret(${secret})}\` },`,
      '  body: JSON.stringify({ text: \'Hello\' }),',
      '});',
      `if (!answer.ok) throw new Error(\`The other side answered \${answer.status}\`);`,
      'const given = await answer.json();',
    ),
    setTimeout: () => '// Waits for a second.\nawait new Promise((go) => { setTimeout(go, 1000); });',
    clearTimeout: () => 'const timer = setTimeout(() => { console.log(\'Too slow\'); }, 5000);\nclearTimeout(timer);',
    setInterval: () => 'const timer = setInterval(() => { console.log(\'Still at work\'); }, 10_000);\nclearInterval(timer);',
    clearInterval: () => 'const timer = setInterval(() => { console.log(\'Still at work\'); }, 10_000);\nclearInterval(timer);',
    structuredClone: () => 'const copy = structuredClone({ tags: [\'a\', \'b\'] });', atob: () => 'console.log(atob(\'SGVsbG8=\')); // Hello', btoa: () => 'console.log(btoa(\'Hello\')); // SGVsbG8=',
    URL: () => 'const address = new URL(\'/list\', \'https://example.com\');\naddress.searchParams.set(\'page\', \'2\');\nconsole.log(address.href);',
    URLSearchParams: () => 'const form = new URLSearchParams({ page: \'2\' });\nawait fetch(\'https://example.com/list\', { method: \'POST\', body: form });',
    Headers: () => 'const headers = new Headers({ Accept: \'application/json\' });\nawait fetch(\'https://example.com/list\', { headers });',
    Request: () => 'const request = new Request(\'https://example.com/list\', { method: \'DELETE\' });\nconst answer = await fetch(request);',
    Response: () => 'const answer = new Response(\'{"page":2}\', { status: 200 });\nconsole.log((await answer.json()).page);',
    AbortController: () => `${STOP}setTimeout(() => { stop.abort(); }, 5000);\nconst answer = await fetch('https://example.com/list', { signal: stop.signal });`,
    AbortSignal: () => 'const answer = await fetch(\'https://example.com/list\', { signal: AbortSignal.timeout(5000) });',
    TextEncoder: () => 'const bytes = new TextEncoder().encode(\'Grüße\');\nconsole.log(btoa(String.fromCharCode(...bytes)));',
    TextDecoder: () => 'const answer = await fetch(\'https://example.com/old.csv\');\nconst text = new TextDecoder().decode(await answer.arrayBuffer());',
  },
  Base: {
    getTable: ({ table }) => `const table = base.getTable(${table});\nconsole.log(table.name, table.id);`,
    getCollaborator: () => 'const [first] = base.activeCollaborators;\nconst person = first ? base.getCollaborator(first.id) : null;\nconsole.log(person?.name);',
  },
  Table: {
    getField: (named) => `${TABLE(named)}const field = table.getField(${named.field});\nconsole.log(field.type);`,
    getView: (named) => `${TABLE(named)}const view = table.getView(${named.view});\nconst query = await view.selectRecordsAsync({ fields: [${named.field}] });`,
    ...select(TABLE, 'table'),
    createRecordAsync: (named) => `${TABLE(named)}const id = await table.createRecordAsync({ ${named.field}: ${named.value} });\nconsole.log(id);`,
    createRecordsAsync: (named) => lines(
      `${TABLE(named)}const ids = await table.createRecordsAsync([`,
      `  { fields: { ${named.field}: ${named.value} } },`,
      `  { fields: { ${named.field}: ${named.value} } },`,
      ']);',
      'console.log(ids.length);',
    ),
    updateRecordAsync: (named) => `${FIRST(named)}if (record) await table.updateRecordAsync(record, { ${named.field}: ${named.value} });`,
    updateRecordsAsync: (named) => lines(
      `${QUERY(named)}const updates = query.records.map((record) => ({ id: record.id, fields: { ${named.field}: ${named.value} } }));`,
      '// 50 at once are the most.',
      'while (updates.length > 0) await table.updateRecordsAsync(updates.splice(0, 50));',
    ),
    deleteRecordAsync: (named) => `${FIRST(named)}if (record) await table.deleteRecordAsync(record);`,
    deleteRecordsAsync: (named) => lines(
      `${QUERY(named)}const empty = query.records.filter((record) => record.name === '');`,
      '// 50 at once are the most.',
      'while (empty.length > 0) await table.deleteRecordsAsync(empty.splice(0, 50));',
    ),
  },
  View: select((named) => `const view = base.getTable(${named.table}).getView(${named.view});\n`, 'view'),
  QueryResult: { getRecord: (named) => `${QUERY(named)}const [id] = query.recordIds;\nif (id) console.log(query.getRecord(id).name);` },
  Record: {
    getCellValue: (named) => `${QUERY(named)}for (const record of query.records) console.log(record.getCellValue(${named.field}));`,
    getCellValueAsString: (named) => `${QUERY(named)}for (const record of query.records) console.log(record.getCellValueAsString(${named.field}));`,
  },
  Input: { config: ({ input }) => `const config = input.config();\nconsole.log(config[${input}]);`,
    secret: ({ secret }) => `const key = input.secret(${secret});\nawait fetch('https://example.com/list', { headers: { Authorization: \`Bearer \${key}\` } });` },
  Output: { set: ({ output }) => `output.set(${output}, 5);` },
  Console: { log: logs('log'), info: logs('info'), warn: logs('warn'), error: logs('error'), debug: logs('debug') },
  Crypto: { randomUUID: () => 'console.log(crypto.randomUUID());', getRandomValues: () => 'const bytes = crypto.getRandomValues(new Uint8Array(16));' },
  Response: {
    text: () => `${ANSWER}console.log(await answer.text());`, json: () => `${ANSWER}if (answer.ok) console.log(await answer.json());`, arrayBuffer: () => `${ANSWER}${BYTES('answer')}`,
    clone: () => `${ANSWER}console.log(await answer.clone().text());\nconst given = await answer.json();`,
  },
  Request: { text: () => `${REQUEST}console.log(await request.text());`, json: () => `${REQUEST}console.log((await request.json()).page);`, arrayBuffer: () => `${REQUEST}${BYTES('request')}`,
    clone: () => `${REQUEST}const again = request.clone();\nawait fetch(request);\nawait fetch(again);` },
  Headers: pairs('const all = new Headers({ Accept: \'application/json\' });\n', 'Accept', 'text/plain'),
  URL: { toString: () => `console.log(new URL(${URL_TEXT}).toString());`, toJSON: () => `console.log(new URL(${URL_TEXT}).toJSON());` },
  URLSearchParams: {
    ...pairs(`const all = new URL(${URL_TEXT}).searchParams;\n`, 'tag', 'c'), getAll: () => `const all = new URL(${URL_TEXT}).searchParams;\nconsole.log(all.getAll('tag')); // a and b`,
    sort: () => `const all = new URL(${URL_TEXT}).searchParams;\nall.sort();`, toString: () => 'console.log(new URLSearchParams({ page: \'2\' }).toString()); // page=2',
  },
  AbortController: { abort: () => `${STOP}setTimeout(() => { stop.abort(); }, 5000);\nconst answer = await fetch('https://example.com/list', { signal: stop.signal });` },
  AbortSignal: {
    throwIfAborted: () => `${STOP}// Between two pieces of work:\nstop.signal.throwIfAborted();`,
    addEventListener: () => `${STOP}stop.signal.addEventListener('abort', () => { console.warn('Stopped'); });`,
    removeEventListener: () => `${STOP}const tell = () => { console.warn('Stopped'); };\nstop.signal.addEventListener('abort', tell);\nstop.signal.removeEventListener('abort', tell);`,
  },
  TextEncoder: { encode: () => 'const bytes = new TextEncoder().encode(\'Grüße\');\nconsole.log(bytes.length); // 7' },
  TextDecoder: { decode: () => 'console.log(new TextDecoder().decode(new Uint8Array([72, 105]))); // Hi' },
  'typeof URL': { canParse: () => 'if (!URL.canParse(\'example.com\')) console.warn(\'The https:// is missing\');' },
  'typeof AbortSignal': {
    abort: () => 'console.log(AbortSignal.abort().aborted); // true', timeout: () => 'const answer = await fetch(\'https://example.com/list\', { signal: AbortSignal.timeout(5000) });',
  },
};
/** null: a value, which its line explains well enough. `kind`: as the reference calls it, null for what is there everywhere. */
export const exampleOf = (kind: string | null, member: string, named: Named): string | null => EXAMPLES[kind ?? '']?.[member]?.(named) ?? null;
