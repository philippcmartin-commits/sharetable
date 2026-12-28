/**
 * Everything a script can use, as data: the editor makes completion and help from it. `test/reference.test.ts` compares it with what is
 * really there, in both directions. No import may stand here, because the browser loads this file.
 */
interface ScriptParameter { name: string; type: string; optional: boolean }
interface ScriptMember {
  name: string; kind: 'function' | 'value' | 'class'; /** Of a function or of `new`. */ parameters: ScriptParameter[];
  /** Type of the value or of what a function gives. A name from `SCRIPT_REFERENCE` leads on to its members. */ gives: string;
  text: string;
}
interface ScriptKind { /** `null`: these are globals. */ name: string | null; text: string; members: ScriptMember[] }

/** `a: string, b?: { c: number, d: string }`, split at the commas that stand outside of brackets. */
function parametersIn(text: string): ScriptParameter[] {
  const parts: string[] = [''];
  let depth = 0;
  for (const sign of text) {
    if ('({['.includes(sign)) depth += 1;
    if (')}]'.includes(sign)) depth -= 1;
    if (sign === ',' && depth === 0) parts.push(''); else parts[parts.length - 1] += sign;
  }
  return parts.filter((part) => part !== '').map((part) => {
    const [, name = '', optional, type = ''] = /^(\S+?)(\?)?: (.*)$/.exec(part.trim()) ?? [];
    return { name, type, optional: optional === '?' };
  });
}
const run = (name: string, parameters: string, gives: string, text: string): ScriptMember => ({ name, kind: 'function', parameters: parametersIn(parameters), gives, text });
const value = (name: string, gives: string, text: string): ScriptMember => ({ name, kind: 'value', parameters: [], gives, text });
const made = (name: string, parameters: string, text: string): ScriptMember => ({ name, kind: 'class', parameters: parametersIn(parameters), gives: name, text });
const kind = (name: string | null, text: string, members: ScriptMember[]): ScriptKind => ({ name, text, members });

const OPTIONS = '{ fields?: (string | Field)[], sorts?: { field: string | Field; direction?: "asc" | "desc" }[], recordIds?: string[] }';
const SELECT = [
  run('selectRecordsAsync', `options?: ${OPTIONS}`, 'Promise<QueryResult>', 'Reads records. Name the fields you need: that is much faster than all of them.'),
  run('selectRecordAsync', 'recordId: string, options?: { fields?: (string | Field)[] }', 'Promise<Record | null>', 'Reads one record, or gives null if it isn\'t there.'),
];
const NAMED = (what: string): ScriptMember[] => [value('id', 'string', `The ID of the ${what}. It stays the same when the name changes.`), value('name', 'string', `The name of the ${what}.`)];
const PAIRS = (what: string): ScriptMember[] => [
  run('append', 'name: string, value: string', 'void', `Adds a ${what} and keeps those with the same name.`),
  run('delete', what === 'header' ? 'name: string' : 'name: string, value?: string', 'void', `Removes every ${what} with this name.`),
  run('get', 'name: string', 'string | null', `The value of the ${what}, or null.`),
  run('has', what === 'header' ? 'name: string' : 'name: string, value?: string', 'boolean', `Is there a ${what} with this name?`),
  run('set', 'name: string, value: string', 'void', `Sets the ${what} and replaces those with the same name.`),
  run('forEach', 'run: (value: string; name: string) => void', 'void', `Calls a function for each ${what}.`),
  run('keys', '', 'Iterator<string>', 'All names, for a loop.'),
  run('values', '', 'Iterator<string>', 'All values, for a loop.'),
  run('entries', '', 'Iterator<[string, string]>', 'All pairs of name and value, for a loop.'),
];
const BODY = [
  value('bodyUsed', 'boolean', 'Was the body read already?'),
  run('text', '', 'Promise<string>', 'The body as text. A body can be read once.'),
  run('json', '', 'Promise<any>', 'The body read as JSON. A body can be read once.'),
  run('arrayBuffer', '', 'Promise<ArrayBuffer>', 'The body as bytes. A body can be read once.'),
];
const FETCH = '{ method?: string, headers?: object | Headers, body?: string | URLSearchParams | ArrayBuffer, redirect?: "follow" | "error" | "manual", signal?: AbortSignal }';
const LOG = 'Writes to the log of the run.';

export const SCRIPT_REFERENCE: readonly ScriptKind[] = [
  kind(null, 'Available everywhere in a script', [
    value('base', 'Base', 'The base that the automation belongs to, with its tables, fields and people.'),
    value('input', 'Input', 'What the step gives the script.'),
    value('output', 'Output', 'What the script gives to later steps.'),
    value('console', 'Console', 'Writes to the log of the run.'),
    value('crypto', 'Crypto', 'Random IDs and bytes.'),
    run('fetch', `url: string | URL | Request, options?: ${FETCH}`, 'Promise<Response>', 'Sends a request to an address on the internet. The number of requests in one run is limited.'),
    run('setTimeout', 'run: () => void, ms?: number, ...given?: any', 'number', 'Calls a function later. The script doesn\'t wait for it at its end: await a promise for that.'),
    run('clearTimeout', 'id: number', 'void', 'Takes back a setTimeout.'),
    run('setInterval', 'run: () => void, ms?: number, ...given?: any', 'number', 'Calls a function again and again, until clearInterval or the end of the script.'),
    run('clearInterval', 'id: number', 'void', 'Ends a setInterval.'),
    run('structuredClone', 'value: any', 'any', 'A deep copy of a value.'),
    run('atob', 'text: string', 'string', 'Reads Base64.'),
    run('btoa', 'text: string', 'string', 'Writes Base64. For letters outside of Latin use TextEncoder first.'),
    made('URL', 'url: string, base?: string | URL', 'Takes an address apart and puts it together.'),
    made('URLSearchParams', 'init?: string | object', 'The part of an address after the question mark.'),
    made('Headers', 'init?: object', 'The headers of a request or an answer.'),
    made('Request', `url: string | URL, options?: ${FETCH}`, 'A request that fetch can send.'),
    made('Response', 'body?: string, options?: { status?: number, statusText?: string, headers?: object }', 'The answer of a request.'),
    made('AbortController', '', 'Stops a fetch: give it the signal, then call abort().'),
    made('AbortSignal', '', 'Tells a fetch that it should stop. Comes from an AbortController or AbortSignal.timeout().'),
    made('TextEncoder', '', 'Turns a text into bytes (UTF-8).'),
    made('TextDecoder', 'encoding?: string, options?: { fatal?: boolean, ignoreBOM?: boolean }', 'Turns bytes into a text (UTF-8).'),
  ]),
  kind('Base', 'The base of the automation', [
    ...NAMED('base'),
    value('tables', 'Table[]', 'All tables.'),
    value('activeCollaborators', 'Collaborator[]', 'The people who can use this base, each with id and name.'),
    run('getTable', 'idOrName: string', 'Table', 'A table by its name or ID. An error if there is none.'),
    run('getCollaborator', 'idOrName: string | object', 'Collaborator | null', 'A person by ID or name, or null.'),
  ]),
  kind('Table', 'A table', [
    ...NAMED('table'),
    value('description', 'string', 'The description of the table.'),
    value('url', 'string', 'The address of the table in the app.'),
    value('fields', 'Field[]', 'All fields.'),
    value('views', 'View[]', 'All views.'),
    value('primaryField', 'Field', 'The field that names the records.'),
    run('getField', 'idOrName: string', 'Field', 'A field by its name or ID. An error if there is none.'),
    run('getView', 'idOrName: string', 'View', 'A view by its name or ID. An error if there is none.'),
    ...SELECT,
    run('createRecordAsync', 'fields?: object', 'Promise<string>', 'Makes a record and gives its ID. The fields stand under their name or ID.'),
    run('createRecordsAsync', 'records: { fields: object }[]', 'Promise<string[]>', 'Makes up to 50 records, all or none, and gives their IDs.'),
    run('updateRecordAsync', 'recordOrId: string | Record, fields: object', 'Promise<void>', 'Changes the fields that you name. null empties a field.'),
    run('updateRecordsAsync', 'records: { id: string; fields: object }[]', 'Promise<void>', 'Changes up to 50 records, all or none.'),
    run('deleteRecordAsync', 'recordOrId: string | Record', 'Promise<void>', 'Deletes a record.'),
    run('deleteRecordsAsync', 'recordsOrIds: (string | Record)[]', 'Promise<void>', 'Deletes up to 50 records, all or none.'),
  ]),
  kind('View', 'A view of a table', [
    ...NAMED('view'),
    value('type', 'string', 'The kind of view, such as "grid".'),
    value('url', 'string', 'The address of the view in the app.'),
    ...SELECT,
  ]),
  kind('Field', 'A field of a table', [
    ...NAMED('field'),
    value('description', 'string', 'The description of the field.'),
    value('type', 'string', 'The type, such as "singleLineText" or "multipleRecordLinks".'),
    value('options', 'object | null', 'What belongs to the type, for example options.choices of a select.'),
    value('isComputed', 'boolean', 'Is it filled by the server? Then a script can\'t write to it.'),
  ]),
  kind('QueryResult', 'The records of one reading', [
    value('records', 'Record[]', 'The records, as they were when they were read.'),
    value('recordIds', 'string[]', 'Their IDs, in the same order.'),
    run('getRecord', 'recordId: string', 'Record', 'One of these records by its ID. An error if it isn\'t among them.'),
  ]),
  kind('Record', 'A copy of a record from the moment it was read', [
    ...NAMED('record'),
    run('getCellValue', 'fieldOrName: string | Field', 'any', 'The value of a field. Its shape depends on the type; an empty one is null, an unticked box false.'),
    run('getCellValueAsString', 'fieldOrName: string | Field', 'string', 'The value of a field as text, as it is shown. Empty: \'\'.'),
  ]),
  kind('Input', 'What the step gives the script', [
    run('config', '', 'object', 'The inputs of the step by their names.'),
    run('secret', 'name: string', 'string', 'A secret of the base that this step may use.'),
  ]),
  kind('Output', 'What the script gives to later steps', [run('set', 'name: string, value: any', 'void', 'Gives a value to later steps. It can be everything that JSON can hold.')]),
  kind('Console', 'The log of the run', ['log', 'info', 'warn', 'error', 'debug'].map((name) => run(name, '...values?: any', 'void', LOG))),
  kind('Crypto', 'Random IDs and bytes', [
    run('randomUUID', '', 'string', 'A new random ID.'),
    run('getRandomValues', 'list: Uint8Array', 'Uint8Array', 'Fills a typed array with random numbers.'),
  ]),
  kind('Response', 'The answer of a request', [
    value('ok', 'boolean', 'Is the status from 200 to 299? fetch gives no error for others.'),
    value('status', 'number', 'The status, such as 200 or 404.'),
    value('statusText', 'string', 'The status in words.'),
    value('url', 'string', 'The address that answered in the end.'),
    value('redirected', 'boolean', 'Did another address answer than the one asked?'),
    value('headers', 'Headers', 'The headers of the answer.'),
    ...BODY,
    run('clone', '', 'Response', 'A copy, to read the body twice.'),
  ]),
  kind('Request', 'A request that fetch can send', [
    value('url', 'string', 'The address.'),
    value('method', 'string', 'The method, such as "GET".'),
    value('headers', 'Headers', 'The headers.'),
    value('redirect', 'string', 'What happens when the address sends to another one. On another server only usual headers go along, such as Accept and Content-Type, and none of your own.'),
    value('signal', 'AbortSignal | null', 'What can stop it.'),
    ...BODY,
    run('clone', '', 'Request', 'A copy of the request.'),
  ]),
  kind('Headers', 'The headers of a request or an answer', PAIRS('header')),
  kind('URL', 'An address, taken apart', [
    value('href', 'string', 'The whole address.'),
    value('origin', 'string', 'Protocol, host and port. Can\'t be changed.'),
    value('protocol', 'string', 'Such as "https:".'),
    value('username', 'string', 'The user name in the address.'),
    value('password', 'string', 'The password in the address.'),
    value('host', 'string', 'Host with port.'),
    value('hostname', 'string', 'Host without port.'),
    value('port', 'string', 'The port, or \'\' for the usual one.'),
    value('pathname', 'string', 'The path, starting with "/".'),
    value('search', 'string', 'What follows the question mark, with it.'),
    value('hash', 'string', 'What follows the "#", with it.'),
    value('searchParams', 'URLSearchParams', 'What follows the question mark, name by name.'),
    run('toString', '', 'string', 'The whole address.'),
    run('toJSON', '', 'string', 'The whole address.'),
  ]),
  kind('URLSearchParams', 'The part of an address after the question mark', [
    ...PAIRS('parameter'),
    value('size', 'number', 'How many there are.'),
    run('getAll', 'name: string', 'string[]', 'All values with this name.'),
    run('sort', '', 'void', 'Sorts by name.'),
    run('toString', '', 'string', 'All of them as they stand in an address, without the question mark.'),
  ]),
  kind('AbortController', 'Stops a fetch', [
    value('signal', 'AbortSignal', 'Goes into the options of fetch.'),
    run('abort', 'reason?: any', 'void', 'Stops waiting for everything that has the signal. What the server has begun to send, it ends.'),
  ]),
  kind('AbortSignal', 'Tells a fetch that it should stop', [
    value('aborted', 'boolean', 'Was it stopped?'),
    value('reason', 'any', 'Why it was stopped.'),
    value('onabort', 'function | null', 'Called when it is stopped.'),
    run('throwIfAborted', '', 'void', 'An error if it was stopped.'),
    run('addEventListener', 'type: "abort", run: () => void', 'void', 'Calls a function when it is stopped.'),
    run('removeEventListener', 'type: "abort", run: () => void', 'void', 'Takes back addEventListener.'),
  ]),
  kind('TextEncoder', 'Turns a text into bytes', [
    value('encoding', 'string', 'Always "utf-8".'),
    run('encode', 'text?: string', 'Uint8Array', 'The bytes of a text.'),
  ]),
  kind('TextDecoder', 'Turns bytes into a text', [
    value('encoding', 'string', 'Always "utf-8".'),
    value('fatal', 'boolean', 'Are wrong bytes an error?'),
    value('ignoreBOM', 'boolean', 'Does a mark at the start stay in the text?'),
    run('decode', 'bytes?: ArrayBuffer | Uint8Array', 'string', 'The text of the bytes.'),
  ]),
  kind('typeof URL', 'Without an address', [run('canParse', 'url: string, base?: string | URL', 'boolean', 'Is this a whole address?')]),
  kind('typeof AbortSignal', 'Signals without a controller', [
    run('abort', 'reason?: any', 'AbortSignal', 'A signal that was stopped already.'),
    run('timeout', 'ms: number', 'AbortSignal', 'A signal that stops after this time.'),
  ]),
];
