import { runInNewContext } from 'node:vm';
import { afterEach, expect, it } from 'vitest';
import { SCRIPT_REFERENCE } from '../src/index.ts';
import { MISSING } from '../src/inside/missing.ts';
import { record } from './support/data.ts';
import { endRunners, valueOf } from './support/server.ts';

afterEach(endRunners);
/** Where the names that only say that they aren't there belong. */
const MISSING_IN: Record<string, string> = { base: 'Base', table: 'Table', field: 'Field', input: 'Input', output: 'Output', console: 'Console', response: 'Response' };

it('the reference has everything that is there, and nothing else', async () => {
  const found = await valueOf(`
    const table = base.tables[0];
    const query = await table.selectRecordsAsync();
    const things = { Base: base, Table: table, View: table.views[0], Field: table.fields[0], QueryResult: query, Record: query.records[0], Input: input, Output: output, Console: console, Crypto: crypto,
      Response: new Response(), Request: new Request('https://a.b'), Headers: new Headers(), URL: new URL('https://a.b'), URLSearchParams: new URLSearchParams(),
      AbortController: new AbortController(), AbortSignal: AbortSignal.abort(), TextEncoder: new TextEncoder(), TextDecoder: new TextDecoder() };
    const members = (thing) => {
      const out = {};
      for (let at = thing; at && at !== Object.prototype && at !== Function.prototype; at = Object.getPrototypeOf(at)) {
        for (const [name, property] of Object.entries(Object.getOwnPropertyDescriptors(at))) if (name !== 'constructor') out[name] = typeof property.value === 'function' ? 'function' : 'value';
      }
      return out;
    };
    const all = Object.fromEntries(Object.entries(things).map(([name, thing]) => [name, members(thing)]));
    for (const kind of [URL, URLSearchParams, Headers, Request, Response, AbortController, AbortSignal, TextEncoder, TextDecoder]) {
      const own = members(kind); delete own.prototype; delete own.name; delete own.length;
      if (Object.keys(own).length > 0) all['typeof ' + kind.name] = own;
    }
    const isClass = (value) => typeof value === 'function' && value.prototype !== undefined;
    all.globals = Object.fromEntries(Object.getOwnPropertyNames(globalThis).map((name) => [name, isClass(globalThis[name]) ? 'class' : typeof globalThis[name] === 'function' ? 'function' : 'value']));
    return all;`, { selectRecords: () => [record('One')] }) as Record<string, Record<string, string>>;

  const known = new Set(runInNewContext('Object.getOwnPropertyNames(globalThis)') as string[]);
  const globals = Object.entries(found['globals'] ?? {}).filter(([name]) => name === 'console' || !known.has(name));
  const really: Record<string, Record<string, string>> = { ...found, globals: Object.fromEntries(globals) };
  for (const [owner, { names }] of Object.entries(MISSING)) for (const name of names) {
    const members = really[MISSING_IN[owner] ?? 'globals'];
    expect(members?.[name], `${owner}.${name}`).toBeDefined();
    delete members?.[name];
  }
  // Only for JSON.stringify.
  for (const owner of ['Base', 'Table', 'View', 'Field', 'Record']) delete really[owner]?.['toJSON'];
  // Only there to say that a body can't be read in parts.
  for (const owner of ['Response', 'Request']) { expect(really[owner]?.['body']).toBe('value'); delete really[owner]?.['body']; }

  const written = Object.fromEntries(SCRIPT_REFERENCE.map(({ name, members }) => [name ?? 'globals', Object.fromEntries(members.map((member) => [member.name, member.kind]))]));
  expect(really).toEqual(written);
});

it('every entry says what it does, and names parameters and types that can be read', () => {
  const kinds = new Set(SCRIPT_REFERENCE.map(({ name }) => name));
  const names: string[] = [];
  for (const { name, text, members } of SCRIPT_REFERENCE) {
    expect(text).not.toBe('');
    for (const member of members) {
      names.push(`${name}.${member.name}`);
      expect(member.text, member.name).toMatch(/^[^\n]{8,200}[.!?')]$/);
      for (const parameter of member.parameters) expect(parameter.type.split('{').length, `${member.name}(${parameter.name})`).toBe(parameter.type.split('}').length);
      if (member.kind === 'class') expect(kinds.has(member.gives)).toBe(true);
    }
  }
  expect(new Set(names).size).toBe(names.length);
  const update = SCRIPT_REFERENCE.find(({ name }) => name === 'Table')?.members.find(({ name }) => name === 'updateRecordsAsync');
  expect(update).toEqual({ name: 'updateRecordsAsync', kind: 'function', gives: 'Promise<void>', text: 'Changes up to 50 records, all or none.',
    parameters: [{ name: 'records', type: '{ id: string; fields: object }[]', optional: false }] });
  const parameters = (owner: string | null, wanted: string) => SCRIPT_REFERENCE.find(({ name }) => name === owner)?.members.find(({ name }) => name === wanted)?.parameters;
  expect(parameters('Table', 'selectRecordAsync')).toEqual([{ name: 'recordId', type: 'string', optional: false }, { name: 'options', type: '{ fields?: (string | Field)[] }', optional: true }]);
  expect(parameters('Table', 'selectRecordsAsync')?.map(({ name }) => name)).toEqual(['options']);
  expect(parameters(null, 'fetch')?.map(({ name, optional }) => [name, optional])).toEqual([['url', false], ['options', true]]);
  expect(parameters(null, 'setTimeout')?.map(({ name }) => name)).toEqual(['run', 'ms', '...given']);
});
