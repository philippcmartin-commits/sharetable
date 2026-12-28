import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CELL_MESSAGES, toldError } from '../../src/formula/messages.ts';
import { inLanguage } from '../../src/language/inLanguage.ts';

const folder = (path: string): string[] => readdirSync(new URL(`../../src/${path}/`, import.meta.url)).filter((name) => name.endsWith('.ts')).map((name) => readFileSync(new URL(`../../src/${path}/${name}`, import.meta.url), 'utf8'));

it('knows every message that a cell can show', () => {
  const code = ['formula', 'formula/functions', 'data/calculation'].flatMap(folder).join('\n');
  const said = [...code.matchAll(/(?:new FormulaError\('\w+', |failed\((?:.*(?:: |\?\? ))?)'([^']+)'/g)].map(([, text]) => text!);
  expect(said.length).toBeGreaterThan(40);
  expect(said.filter((text) => !CELL_MESSAGES.has(text))).toEqual([]);
});

it('tells them in the language of whoever reads, but not what the author of a formula wrote', () => {
  inLanguage('de', () => {
    expect(toldError({ error: 'ERROR', message: 'This date does not exist' }).message).toBe('Dieses Datum gibt es nicht');
    expect(toldError({ error: 'ERROR', message: 'Open' }).message).toBe('Open');
  });
  expect(toldError({ error: 'ERROR', message: 'This date does not exist' }).message).toBe('This date does not exist');
});
