import { SCRIPT_REFERENCE } from '@sharetable/script-runner/reference';
import { describe, expect, it } from 'vitest';
import { ABSENT } from '../../../src/automations/script/code/absent.ts';
import { treeOf } from '../../../src/automations/script/code/nodes.ts';
import type { World } from '../../../src/automations/script/code/world.ts';
import { exampleOf, namedFor } from '../../../src/automations/script/help/examples.ts';
import { seen, world } from './world.ts';

const all = SCRIPT_REFERENCE.flatMap((kind) => kind.members.map((member) => ({ kind: kind.name, member })));
const words = (code: string): Set<string> => {
  const found = new Set<string>();
  treeOf(code).iterate({ enter: ({ name, from, to }) => { if (/^(PropertyName|VariableName)$/.test(name)) found.add(code.slice(from, to)); } });
  return found;
};

describe('each function has an example', () => {
  it.each(all.filter(({ member }) => member.kind !== 'value').map(({ kind, member }) => [kind ?? 'everywhere', member.name, exampleOf(kind, member.name, namedFor(world))] as const))('%s: %s',
    (_, name, example) => {
    expect(example).not.toBeNull();
    expect(words(example ?? '')).toContain(name);
    expect(seen(example ?? '')).toEqual([]);
  });
});
it('and each thing that is there from the beginning', () => {
  for (const { member } of all.filter(({ kind }) => kind === null)) expect(words(exampleOf(null, member.name, namedFor(world)) ?? '')).toContain(member.name);
});
it('with the names of the first table, written so that no name can end the text', () => {
  expect(exampleOf('Table', 'getField', namedFor(world))).toBe('const table = base.getTable(\'Projects\');\nconst field = table.getField(\'Title\');\nconsole.log(field.type);');
  const [table] = world.tables;
  if (!table) throw new Error('The invented base has tables');
  const odd: World = { ...world, tables: [{ ...table, name: 'It\'s "new" \\', fields: table.fields.filter(({ type }) => type === 'number').map((field) => ({ ...field, name: 'Größe `${x}`' })) }] };
  for (const { kind, member } of all) expect(seen(exampleOf(kind, member.name, namedFor(odd)) ?? '', odd)).toEqual([]);
  expect(exampleOf('Table', 'createRecordAsync', namedFor(odd))).toContain('{ \'Größe `${x}`\': 5 }');
});
it('an empty base gets invented names', () => { expect(exampleOf('Table', 'getView', namedFor({ tables: [], inputs: [], secrets: [], outputs: [] }))).toContain('base.getTable(\'Projects\')'); });
it('what is called missing is really missing', () => {
  for (const [kind, absent] of Object.entries(ABSENT)) {
    const there = new Set(all.filter((one) => (one.kind ?? '') === kind).map(({ member }) => member.name));
    for (const name of absent.flatMap(({ names }) => names)) expect(there, `${kind}.${name}`).not.toContain(name);
  }
});
