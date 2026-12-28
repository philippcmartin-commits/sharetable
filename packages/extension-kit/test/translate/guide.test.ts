import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { translate } from '../../src/translate/translate.ts';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const example = readdirSync(new URL('../../example/', import.meta.url)).map((path) => ({ path, text: read(`../../example/${path}`) }));
const guide = read('../../../../docs/extensions.md');

test('the example can be translated as it is', async () => {
  expect(await translate(example)).toMatchObject({ ok: true, manifest: { name: 'Due soon' } });
});
test.each([['cards', 'Cards by state'], ['numbers', 'Numbers by group'], ['client-dashboard', 'Client dashboard']])('the example "%s" can be translated as it is', async (folder, name) => {
  const files = readdirSync(new URL(`../../examples/${folder}/`, import.meta.url)).map((path) => ({ path, text: read(`../../examples/${folder}/${path}`) }));
  expect(await translate(files)).toMatchObject({ ok: true, manifest: { name } });
});
test('the guide shows exactly the files of the example', () => {
  const shown = new Map([...guide.matchAll(/^`([^`]+)`\n\n```\w+\n([^]*?)\n```$/gm)].map((found) => [found[1], found[2]]));
  expect(Object.fromEntries(shown)).toEqual(Object.fromEntries(example.map(({ path, text }) => [path, text.trimEnd()])));
});
test('the guide names everything that can be imported', () => {
  const names = [...read('../../src/api/index.ts').matchAll(/export \{([^}]+)\}/g)].flatMap((found) => (found[1] ?? '').split(',').map((name) => name.trim())).filter((name) => name !== '' && !name.startsWith('type '));
  expect(names.length).toBeGreaterThan(15);
  expect(names.filter((name) => !guide.includes(name))).toEqual([]);
});
