import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { checkParcel } from '../../src/app/checkParcel.ts';
import { craft } from './zip/craft.ts';
import { parcelFolder } from './parcels.ts';

const GUIDE = readFileSync(join(import.meta.dirname, '../../../../docs/writing-a-parcel.md'), 'utf8');
/** Exactly what stands on the page, so it can't become wrong unnoticed. */
function example(change: (text: string, name: string) => string = (text) => text): string {
  const folder = parcelFolder();
  mkdirSync(join(folder, 'records'));
  mkdirSync(join(folder, 'files'));
  const parts = [...GUIDE.matchAll(/^`([\w./]+)`:\n\n```json\n([\s\S]*?)```/gm)];
  expect(parts.map(([, name]) => name)).toEqual(['parcel.json', 'records/tbl00000000000001.jsonl', 'records/tbl00000000000002.jsonl']);
  for (const [, name = '', text = ''] of parts) writeFileSync(join(folder, name), change(text, name));
  writeFileSync(join(folder, 'files', 'plan000000000000001'), 'hello');
  return folder;
}
const check = async (folder: string) => { const { isGood, lines } = await checkParcel(folder); return { isGood, text: lines.join('\n') }; };

it('the example of the guide is good, as a folder and as a ZIP file', async () => {
  const folder = example();
  const { isGood, text } = await check(folder);
  expect(text).toContain('GOOD: everything');
  expect(text).toContain('- records: 4 of 4');
  expect(text).toContain('- files: 1 of 1');
  expect(isGood).toBe(true);
  const names = ['parcel.json', 'records/tbl00000000000001.jsonl', 'records/tbl00000000000002.jsonl', 'files/plan000000000000001'];
  writeFileSync(join(folder, 'it.zip'), craft(names.map((name) => ({ name, text: readFileSync(join(folder, name)) }))));
  expect((await check(join(folder, 'it.zip'))).isGood).toBe(true);
});

it('says every place where the format is not followed', async () => {
  const { isGood, text } = await check(example((text) => text.replace('"type": "singleUser"', '"type": "person"').replace('"tbl00000000000002", "name"', '"table2", "name"').replace('"version": 1', '"version": 1, "extra": 1')));
  expect(isGood).toBe(false);
  expect(text).toMatch(/WRONG: parcel\.json does not follow the format in 3 places/);
  for (const place of ['tables.1.id', 'tables.1.fields.4.type', 'extra']) expect(text).toContain(place);
});
it.each([
  ['the text of a choice', (text: string) => text.replace('"sel00000000000001", "fld00000000000003"', '"Open", "fld00000000000003"'), /Projects \/ State \(value, missing\)/],
  ['a date of a country', (text: string) => text.replace('"2026-02-01"', '"01.02.2026"'), /Tasks \/ Due \(value, missing\).*01\.02\.2026/],
  ['a link to nowhere', (text: string) => text.replace('"rec00000000000012"]', '"rec00000000000099"]'), /Projects \/ Tasks \(link, missing\)/],
  ['a formula with a mistake', (text: string) => text.replace('SUM(values)', 'SOME(values)'), /Projects \/ Hours \(formula, changed\)/],
  ['another result', (text: string) => text.replace('"5.5"', '"7"'), /Projects \/ Hours: 1 of 2 results are others.*“7” there and “5\.5” here/],
  ['a wrong checksum', (text: string) => text.replace('2cf24dba', '2cf24dbb'), /Papers \(file, missing\).*damaged/],
  ['a line that is no JSON', (text: string) => text.replace('{ "id": "rec00000000000002"', '{ id: "rec00000000000002"'), /Projects \(record, missing\)/],
])('says it in words: %s', async (_, change, why) => {
  const { isGood, text } = await check(example(change));
  expect(text).toMatch(why);
  expect(isGood).toBe(false);
});
it('finds records that nothing asks for', async () => {
  const folder = example();
  writeFileSync(join(folder, 'records', 'tbl00000000000003.jsonl'), '{}');
  expect(await check(folder)).toMatchObject({ isGood: false, text: expect.stringContaining('records/tbl00000000000003.jsonl: no table') });
});
it('says so if it isn’t JSON or nothing at all', async () => {
  expect(await check(example((text) => text.replace('"version": 1,', '"version": 1')))).toMatchObject({ isGood: false, text: expect.stringMatching(/^WRONG: parcel\.json is not valid JSON\.\n- .*position/) });
  expect(await check(parcelFolder())).toMatchObject({ isGood: false, text: 'WRONG: There is no parcel.json.' });
});
